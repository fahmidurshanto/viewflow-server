// viewflow-server/config/plans.js

const PLAN_LIMITS = {
  Starter: {
    name: 'Starter',
    maxProperties: 15,
    allowWhatsApp: false,
    allowKanban: true,
    allowPdfExport: false,
    allowCustomTemplates: false,
    allowFeedbackOffers: false
  },
  Growth: {
    name: 'Growth',
    maxProperties: Infinity,
    allowWhatsApp: true,
    allowKanban: true,
    allowPdfExport: true,
    allowCustomTemplates: true,
    allowFeedbackOffers: true
  },
  Enterprise: {
    name: 'Enterprise',
    maxProperties: Infinity,
    allowWhatsApp: true,
    allowKanban: true,
    allowPdfExport: true,
    allowCustomTemplates: true,
    allowFeedbackOffers: true,
    whitelabel: true
  }
};

const getPlanLimits = (plan = 'Starter') => {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.Starter;
};

// Is this account currently entitled to its plan's features? Active
// subscriptions always are; trials are until trialEndsAt (new accounts get
// a 30-day Growth trial, so Growth features work during the trial and stop
// when it expires unpaid). Accounts with no stored status (created before
// the field existed) are grandfathered on their stored plan.
const isSubscriptionOrTrialActive = (user, now = new Date()) => {
  if (!user) return false;
  if (!user.subscriptionStatus) return true;
  if (user.subscriptionStatus === 'active') return true;
  if (user.subscriptionStatus === 'trial') {
    if (!user.trialEndsAt) return true;
    return new Date(user.trialEndsAt) > now;
  }
  return false;
};

// Server-side feature gate: plan flag AND an active/trial subscription.
// Note allowPdfExport is only a flag the frontend reads to show/hide its
// client-side export; there is no server export endpoint to gate.
const hasPlanFeature = (user, featureName, now = new Date()) => {
  if (!user) return false;
  const limits = getPlanLimits(user.subscriptionPlan || 'Starter');
  return Boolean(limits[featureName]) && isSubscriptionOrTrialActive(user, now);
};

module.exports = {
  PLAN_LIMITS,
  getPlanLimits,
  isSubscriptionOrTrialActive,
  hasPlanFeature
};
