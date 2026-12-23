// Ad approval: the user approves ads, then the Zenad team approves them before they run.
const { Campaign, Ad, Brand, User, Activity } = require('./models');
const { planOf, upgradeMsg } = require('./plans');
const credit = require('./credit');
const email = require('./email');
const { PLATFORMS } = require('./platforms');

const platformNames = (ps) => ps.map((p) => (PLATFORMS[p] ? PLATFORMS[p].name : p)).join(', ');
const RUNNING = ['live', 'admin_review'];

class ReviewError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function decideAd(campaign, adId, decision) {
  if (!['review', 'admin_review'].includes(campaign.status) && campaign.adminApprovedAt) throw new ReviewError(409, 'These ads were already approved by Zenad AI.');
  const ad = await Ad.findOne({ _id: adId, campaignId: campaign._id });
  if (!ad) throw new ReviewError(404, 'Ad not found.');
  if (ad.status === 'flagged') throw new ReviewError(409, 'This ad needs edits before it can be approved.');
  ad.status = decision === 'approve' ? 'approved' : 'rejected';
  await ad.save();
  return ad;
}

async function approveAll(campaign) {
  await Ad.updateMany({ campaignId: campaign._id, status: { $in: ['pending', 'rejected'] } }, { $set: { status: 'approved' } });
}

// User sends the approved ads to the Zenad team.
async function submit(campaign, owner) {
  if (campaign.adminApprovedAt) throw new ReviewError(409, 'These ads were already approved.');
  if (campaign.status !== 'review') throw new ReviewError(409, campaign.status === 'admin_review' ? 'These ads are already with Zenad AI for a final check.' : 'This campaign cannot be submitted right now.');
  const approved = await Ad.countDocuments({ campaignId: campaign._id, status: 'approved' });
  if (!approved) throw new ReviewError(409, 'Approve at least one ad first.');
  const plan = planOf(owner);
  const running = await Campaign.countDocuments({ userId: owner._id, status: { $in: RUNNING }, _id: { $ne: campaign._id } });
  if (running >= plan.liveCampaigns) throw new ReviewError(403, upgradeMsg(`You already have ${running} running campaign${running === 1 ? '' : 's'}.`, plan));
  campaign.status = 'admin_review';
  campaign.submittedAt = new Date();
  campaign.reviewNote = undefined;
  await campaign.save();
  await Ad.updateMany({ campaignId: campaign._id, status: 'pending' }, { $set: { status: 'rejected' } }); // not chosen
  await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `You approved ${approved} ad${approved === 1 ? '' : 's'}. Zenad AI is doing a final check before they run.` });
  return approved;
}

async function sendLiveEmail(campaign) {
  if (campaign.liveEmailSentAt) return;
  const [user, brand, approved] = await Promise.all([User.findById(campaign.userId), Brand.findById(campaign.brandId), Ad.countDocuments({ campaignId: campaign._id, status: 'approved' })]);
  if (!user) return;
  campaign.liveEmailSentAt = new Date();
  await campaign.save();
  await email.send({
    to: user.email,
    subject: `Your ads for ${brand ? brand.name : 'your campaign'} are approved and running`,
    title: 'Your ads are approved and now running',
    intro: `Good news: Zenad AI approved your ads and is now targeting buyers and creating your ads on ${platformNames(campaign.platforms)}. You don't need to do anything else.`,
    rows: [
      ['Campaign', brand ? brand.name : 'Campaign'],
      ['Approved ads', String(approved)],
      ['Platforms', platformNames(campaign.platforms)],
      ['Daily budget', `$${campaign.dailyBudget.toFixed(2)}`],
      ...(campaign.durationDays ? [['Total budget charged upfront', `$${(campaign.dailyBudget * campaign.durationDays).toFixed(2)}`]] : []),
      ['Runs for', campaign.durationDays ? `${campaign.durationDays} days` : 'Until you pause it'],
      ...(campaign.partnerName ? [['Created from', campaign.partnerName]] : []),
    ],
    button: { label: 'View campaign', url: `${email.APP()}/#/campaign/${campaign._id}` },
    footnote: campaign.durationDays
      ? 'Your total campaign budget was charged upfront. If you pause early, the unused budget is returned to your Zenad ad credit.'
      : `Your ads use $${campaign.dailyBudget.toFixed(2)} of ad credit per day while live. They pause if credit runs out.`,
  });
}

async function sendNeedsCreditEmail(campaign) {
  const [user, brand] = await Promise.all([User.findById(campaign.userId), Brand.findById(campaign.brandId)]);
  if (!user) return;
  await email.send({
    to: user.email,
    subject: `Your ads for ${brand ? brand.name : 'your campaign'} are approved: add ad credit to start`,
    title: 'Your ads are approved',
    intro: `Zenad AI approved your ads. Add at least $${((campaign.durationDays ? credit.reservationNeededOf(campaign) : Math.round(campaign.dailyBudget * 100)) / 100).toFixed(2)} of ad credit and Zenad AI starts running them on ${platformNames(campaign.platforms)} automatically.`,
    button: { label: 'Buy ad credit', url: `${email.APP()}/#/billing` },
  });
}

// Zenad team approves. Starts the campaign now if there is credit, otherwise when credit arrives.
async function adminApprove(campaign) {
  if (campaign.status !== 'admin_review') throw new ReviewError(409, 'This campaign is not waiting for review.');
  campaign.adminApprovedAt = new Date();
  await campaign.save();
  await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: 'Zenad AI approved your ads.' });
  const status = await require('./activation').activate(campaign);
  if (status === 'awaiting_credit') await sendNeedsCreditEmail(campaign);
  return status;
}

async function adminReject(campaign, note) {
  if (campaign.status !== 'admin_review') throw new ReviewError(409, 'This campaign is not waiting for review.');
  campaign.status = 'review';
  campaign.reviewNote = note;
  await campaign.save();
  await Ad.updateMany({ campaignId: campaign._id, status: 'approved' }, { $set: { status: 'pending' } });
  await Activity.create({ userId: campaign.userId, campaignId: campaign._id, message: `Zenad AI asked for changes: ${note}` });
  const [user, brand] = await Promise.all([User.findById(campaign.userId), Brand.findById(campaign.brandId)]);
  if (user) {
    await email.send({
      to: user.email,
      subject: `Changes needed for your ads (${brand ? brand.name : 'campaign'})`,
      title: 'Your ads need a few changes',
      intro: `Zenad AI reviewed your ads and asked for changes before they can run: ${note}`,
      button: { label: 'Review your ads', url: `${email.APP()}/#/campaign/${campaign._id}` },
    });
  }
}

module.exports = { ReviewError, decideAd, approveAll, submit, adminApprove, adminReject, sendLiveEmail, RUNNING, platformNames };
