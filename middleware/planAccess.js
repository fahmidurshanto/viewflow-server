// viewflow-server/middleware/planAccess.js
const {
  getPlanLimits,
  isSubscriptionOrTrialActive,
  hasPlanFeature
} = require('../config/plans');
const Property = require('../models/Property');

/**
 * Property quota, enforced server-side on POST /api/properties:
 * Starter is capped (see config/plans.js), Growth/Enterprise are
 * unlimited, and an expired trial cannot add properties at all.
 * (Other writes are not locked when a trial expires; only this quota
 * and plan-gated features such as WhatsApp turn off.)
 */
const checkPropertyLimit = async (req, res, next) => {
  try {
    const user = req.user;

    if (user.subscriptionStatus === 'trial' && user.trialEndsAt && new Date(user.trialEndsAt) <= new Date()) {
      return res.status(403).json({
        success: false,
        error: 'Your 30-day free trial has expired. Please select a plan to continue adding properties.',
        code: 'TRIAL_EXPIRED',
        requiresPlanSelection: true
      });
    }

    const userPlan = user.subscriptionPlan || 'Starter';
    const limits = getPlanLimits(userPlan);

    if (limits.maxProperties !== Infinity) {
      const propertyCount = await Property.countDocuments({ user: req.user._id });
      if (propertyCount >= limits.maxProperties) {
        return res.status(403).json({
          success: false,
          error: `You have reached the maximum limit of ${limits.maxProperties} properties for the ${userPlan} plan. Please upgrade to Growth for unlimited listings.`,
          code: 'PLAN_LIMIT_REACHED',
          requiredPlan: 'Growth',
          currentCount: propertyCount,
          maxLimit: limits.maxProperties
        });
      }
    }
    next();
  } catch (error) {
    console.error('Error checking property limits:', error);
    res.status(500).json({ success: false, error: 'Failed to verify subscription limits.' });
  }
};

/**
 * Gate a route on a plan feature flag (e.g. allowWhatsApp). The flag alone
 * is not enough: the subscription/trial must also be active, so an expired
 * Growth trial loses Growth features until the user subscribes.
 */
const requireFeature = (featureName, requiredPlan = 'Growth') => {
  return (req, res, next) => {
    if (!hasPlanFeature(req.user, featureName)) {
      return res.status(403).json({
        success: false,
        error: `The ${featureName} feature requires an active ${requiredPlan} plan or higher.`,
        code: 'FEATURE_GATED',
        feature: featureName,
        requiredPlan
      });
    }
    next();
  };
};

module.exports = {
  checkPropertyLimit,
  requireFeature,
  isSubscriptionOrTrialActive,
  hasPlanFeature
};
