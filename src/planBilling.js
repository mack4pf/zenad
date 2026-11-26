// Activates a yearly plan. Paying again for the same plan adds a year; a different plan starts a new year today.
const { User } = require('./models');
const { PLANS, PAID, planOf } = require('./plans');
const email = require('./email');

const YEAR = 365 * 864e5;

async function activatePlan(userId, planId, { via } = {}) {
  if (!PAID.includes(planId)) throw new Error('unknown plan');
  const user = await User.findById(userId);
  if (!user) throw new Error('user not found');
  const current = planOf(user);
  const from = current.id === planId && user.planExpiresAt ? new Date(user.planExpiresAt).getTime() : Date.now();
  user.plan = planId;
  user.planExpiresAt = new Date(from + YEAR);
  await user.save();
  const plan = PLANS[planId];
  email.send({
    to: user.email,
    subject: `Your Zenad AI ${plan.name} plan is active`,
    title: `Welcome to ${plan.name}`,
    intro: `Your ${plan.name} plan is active until ${user.planExpiresAt.toDateString()}. Everything in it is ready to use now.`,
    rows: [['Plan', `${plan.name} ($${plan.yearlyUsd} per year)`], ['Paid with', via || 'Crypto'], ['Renews', 'You can renew any time before it ends']],
    button: { label: 'Open Zenad AI', url: `${email.APP()}/#/dashboard` },
  }).catch(() => {});
  return user;
}

module.exports = { activatePlan };
