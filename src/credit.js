// Ad credit balance and ledger. Every change to a balance writes a ledger row.
const { User, CreditTx, Campaign, Metric, Activity } = require('./models');
const accrualQueues = new Map();

async function addCredit(userId, cents, type, { ref, note } = {}) {
  const user = await User.findOneAndUpdate({ _id: userId }, { $inc: { creditCents: cents } }, { new: true });
  if (!user) throw new Error('user not found');
  await CreditTx.create({ userId, type, amountCents: cents, balanceAfterCents: user.creditCents, ref, note });
  // New credit can start campaigns that were waiting for it.
  if (cents > 0) setImmediate(() => require('./activation').activatePending(userId).catch((e) => console.error('activation failed:', e.message)));
  return user;
}

const DAY = 864e5;

// Take money from ad credit only if the balance covers it (atomic). Returns the user or null.
async function spend(userId, cents, { ref, note, type = 'spend' } = {}) {
  const user = await User.findOneAndUpdate({ _id: userId, creditCents: { $gte: cents } }, { $inc: { creditCents: -cents } }, { new: true });
  if (!user) return null;
  await CreditTx.create({ userId, type, amountCents: -cents, balanceAfterCents: user.creditCents, ref, note });
  return user;
}

// ---------------------------------------------------------------------------------------
// Ad spend: a live campaign spends its daily budget from ad credit continuously through the day
// (a $24/day campaign spends $1 an hour), so the balance goes down while the ads run and each
// full day adds up to exactly the daily budget. Spending stops at the end of the run, pauses when
// credit runs out (and continues after a top-up), and stops while the campaign is paused.
// One ledger row per campaign per day shows how much was spent that day.

const dailyCentsOf = (c) => Math.round((c.dailyBudget || 0) * 100);
const capOf = (c) => (c.durationDays ? dailyCentsOf(c) * c.durationDays : Infinity);
const reservationNeededOf = (c) => Number.isFinite(capOf(c))
  ? Math.max(0, capOf(c) - (c.chargedCents || 0) - (c.reservedCents || 0))
  : 0;
const utcDay = (d = new Date()) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };

// Enough credit to start or continue: one day of budget.
const canStart = (user, c) => (user.creditCents || 0) >= dailyCentsOf(c);

async function reserveCampaignBudget(c, cents = reservationNeededOf(c)) {
  if (cents <= 0) return await User.findById(c.userId);
  const user = await User.findOneAndUpdate(
    { _id: c.userId, creditCents: { $gte: cents } },
    { $inc: { creditCents: -cents } },
    { new: true },
  );
  if (!user) return null;
  await CreditTx.create({
    userId: c.userId,
    type: 'spend',
    amountCents: -cents,
    balanceAfterCents: user.creditCents,
    ref: String(c._id),
    note: `Campaign budget reserved (${(cents / 100).toFixed(2)} USD)`,
  });
  c.reservedCents = (c.reservedCents || 0) + cents;
  c.budgetPrepaid = true;
  await c.save();
  return user;
}

async function refundCampaignBudget(c) {
  const cents = c.reservedCents || 0;
  if (cents <= 0) return null;
  const updated = await Campaign.findOneAndUpdate(
    { _id: c._id, reservedCents: { $gte: cents } },
    { $inc: { reservedCents: -cents } },
    { new: true },
  );
  if (!updated) return null;
  const user = await addCredit(c.userId, cents, 'refund', {
    ref: String(c._id),
    note: `Unused campaign budget returned (${(cents / 100).toFixed(2)} USD)`,
  });
  c.reservedCents = 0;
  return user;
}

async function ensureCampaignBudget(c) {
  const needed = reservationNeededOf(c);
  if (needed <= 0) return true;
  return Boolean(await reserveCampaignBudget(c, needed));
}

// Start (or restart) the spending clock. Campaigns from the old prepaid system keep the day they
// already paid for: spending resumes when that paid time runs out.
function startClock(c, now = new Date()) {
  const paidUntil = c.nextBillAt && c.nextBillAt > now ? c.nextBillAt : null;
  c.lastAccrualAt = paidUntil || now;
  c.nextBillAt = null;
}

async function ledgerAdd(c, cents, balanceAfter, now) {
  const day = utcDay(now);
  const { Brand } = require('./models');
  const brand = c.brandId ? await Brand.findById(c.brandId) : null;
  await CreditTx.findOneAndUpdate(
    { userId: c.userId, type: 'spend', ref: String(c._id), day },
    { $inc: { amountCents: -cents }, $set: { balanceAfterCents: balanceAfter, note: `Ad spend${brand ? ': ' + brand.name : ''} (${day.toISOString().slice(0, 10)})` } },
    { upsert: true, new: true },
  );
}

// Spend what has built up since the last time. Returns cents spent.
async function accrueCampaign(c, now) {
  if (c.status !== 'live') return 0;
  if (!c.lastAccrualAt) { startClock(c, now); await c.save(); return 0; }
  const elapsed = now - new Date(c.lastAccrualAt);
  if (elapsed <= 0) return 0;
  const dailyCents = dailyCentsOf(c);
  const cap = capOf(c);
  const exact = (elapsed * dailyCents) / DAY + (c.accrualCarry || 0);
  let cents = Math.floor(exact);
  c.accrualCarry = exact - cents;
  cents = Math.min(cents, cap - (c.chargedCents || 0));
  let spent = 0;
  if (cents > 0) {
    if (Number.isFinite(cap) && (c.reservedCents || 0) > 0) {
      spent = Math.min(cents, c.reservedCents);
      c.reservedCents -= spent;
      if (spent < cents) {
        c.status = 'awaiting_credit';
        c.lastAccrualAt = null;
        c.accrualCarry = 0;
      }
    } else {
      let user = await User.findOneAndUpdate({ _id: c.userId, creditCents: { $gte: cents } }, { $inc: { creditCents: -cents } }, { new: true });
      if (user) spent = cents;
      else {
        // Not enough for all of it: spend what is left, then wait for a top-up.
        const owner = await User.findById(c.userId);
        const left = Math.max(0, Math.min(cents, (owner && owner.creditCents) || 0));
        if (left > 0) {
          user = await User.findOneAndUpdate({ _id: c.userId, creditCents: { $gte: left } }, { $inc: { creditCents: -left } }, { new: true });
          if (user) spent = left;
        }
        c.status = 'awaiting_credit';
        c.lastAccrualAt = null;
        c.accrualCarry = 0;
        await Activity.create({ userId: c.userId, campaignId: c._id, message: `Your ad credit ran out, so the ads paused. They continue automatically when you add at least $${(dailyCents / 100).toFixed(2)} of credit.` });
      }
      if (spent) await ledgerAdd(c, spent, user.creditCents, now);
    }
  }
  if (c.status === 'live') c.lastAccrualAt = now;
  c.chargedCents = (c.chargedCents || 0) + spent;
  c.billedDays = dailyCents ? Math.ceil((c.chargedCents || 0) / dailyCents) : 0;
  c.endsAt = Number.isFinite(cap) && dailyCents ? new Date(now.getTime() + ((cap - c.chargedCents) / dailyCents) * DAY) : null;
  if (Number.isFinite(cap) && c.chargedCents >= cap && c.status === 'live') {
    c.status = 'completed';
    c.endsAt = now;
    c.lastAccrualAt = null;
    await Activity.create({ userId: c.userId, campaignId: c._id, message: `Campaign completed: it ran its full ${c.durationDays} day${c.durationDays === 1 ? '' : 's'} and spent $${(c.chargedCents / 100).toFixed(2)}.` });
  }
  await c.save();
  return spent;
}

async function accrue(c, now = new Date()) {
  const id = String(c._id);
  const previous = accrualQueues.get(id) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const queued = previous.then(() => gate);
  accrualQueues.set(id, queued);
  await previous;
  try {
    const current = await Campaign.findById(c._id);
    if (!current) return 0;
    const spent = await accrueCampaign(current, now);
    if (typeof c.set === 'function') c.set(current.toObject());
    else Object.assign(c, current.toObject());
    return spent;
  } finally {
    release();
    if (accrualQueues.get(id) === queued) accrualQueues.delete(id);
  }
}

// Every minute: spend for every live campaign.
async function accrueAll(now = new Date()) {
  const live = await Campaign.find({ status: 'live' });
  for (const c of live) {
    try { await accrue(c, now); } catch (e) { console.error('ad spend error:', e.message); }
  }
}

// Stop the clock (pause): spend up to now first.
async function stopClock(c, now = new Date()) {
  await accrue(c, now);
  c.lastAccrualAt = null;
  c.accrualCarry = 0;
  await refundCampaignBudget(c);
}

function start() {
  const timer = setInterval(() => accrueAll().catch((e) => console.error('ad spend error:', e.message)), 60 * 1000);
  timer.unref();
  return timer;
}

// Kept for older callers: the hourly job now just runs the same spending.
const billDue = () => accrueAll();

// Delivered spend above what was prepaid (rare) is also taken from ad credit.
async function chargeCampaign(campaign) {
  if (campaign.budgetPrepaid) return null;
  const [row] = await Metric.aggregate([{ $match: { campaignId: campaign._id } }, { $group: { _id: null, spend: { $sum: '$spend' } } }]);
  const metricSpendCents = Math.round(((row && row.spend) || 0) * 100);
  const spentCents = Number.isFinite(capOf(campaign)) ? Math.min(metricSpendCents, capOf(campaign)) : metricSpendCents;
  const due = spentCents - (campaign.chargedCents || 0);
  if (due <= 0) return null;
  const user = await spend(campaign.userId, due, {
    ref: String(campaign._id),
    note: 'Delivered ad spend above daily budget',
  });
  if (!user) return null;
  const updated = await Campaign.findOneAndUpdate(
    { _id: campaign._id, chargedCents: campaign.chargedCents || 0 },
    { $set: { chargedCents: spentCents } }, { new: true },
  );
  if (!updated) {
    await addCredit(campaign.userId, due, 'refund', { ref: String(campaign._id), note: 'Duplicate spend charge reversed' });
    return null;
  }
  return due;
}

async function chargeAll() {
  const list = await Campaign.find({ launchedAt: { $ne: null } });
  for (const c of list) {
    try { await chargeCampaign(c); } catch (e) { console.error('charge error:', e.message); }
  }
}

module.exports = { addCredit, spend, accrue, accrueAll, startClock, stopClock, canStart, dailyCentsOf, reservationNeededOf, reserveCampaignBudget, ensureCampaignBudget, billDue, start, chargeCampaign, chargeAll };
