const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stubModule } = require('./helpers');

let propertyCount = 0;
stubModule('models/Property.js', {
  countDocuments: async () => propertyCount
});

const { checkPropertyLimit, requireFeature } = require('../middleware/planAccess');
const { hasPlanFeature, getPlanLimits } = require('../config/plans');

const runMiddleware = async (middleware, user) => {
  const req = { user: { _id: 'user-a', ...user } };
  const result = { status: null, body: null, nextCalled: false };
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; }
  };
  await middleware(req, res, () => { result.nextCalled = true; });
  return result;
};

const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

test('property quota: Starter capped at 15 server-side', async () => {
  propertyCount = 15;
  const blocked = await runMiddleware(checkPropertyLimit, {
    subscriptionPlan: 'Starter',
    subscriptionStatus: 'active'
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'PLAN_LIMIT_REACHED');
  assert.equal(blocked.body.maxLimit, 15);
  assert.equal(blocked.nextCalled, false);

  propertyCount = 14;
  const allowed = await runMiddleware(checkPropertyLimit, {
    subscriptionPlan: 'Starter',
    subscriptionStatus: 'active'
  });
  assert.equal(allowed.nextCalled, true);
});

test('property quota: Growth/Enterprise unlimited, expired trial blocked', async () => {
  propertyCount = 999;
  for (const plan of ['Growth', 'Enterprise']) {
    const result = await runMiddleware(checkPropertyLimit, {
      subscriptionPlan: plan,
      subscriptionStatus: 'active'
    });
    assert.equal(result.nextCalled, true, plan);
  }

  propertyCount = 0;
  const expired = await runMiddleware(checkPropertyLimit, {
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'trial',
    trialEndsAt: inDays(-1)
  });
  assert.equal(expired.status, 403);
  assert.equal(expired.body.code, 'TRIAL_EXPIRED');
});

test('WhatsApp feature gate: plan flag plus active subscription/trial', async () => {
  const gate = requireFeature('allowWhatsApp', 'Growth');

  const starter = await runMiddleware(gate, {
    subscriptionPlan: 'Starter',
    subscriptionStatus: 'active'
  });
  assert.equal(starter.status, 403);
  assert.equal(starter.body.code, 'FEATURE_GATED');

  const growthTrial = await runMiddleware(gate, {
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'trial',
    trialEndsAt: inDays(10)
  });
  assert.equal(growthTrial.nextCalled, true);

  const expiredTrial = await runMiddleware(gate, {
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'trial',
    trialEndsAt: inDays(-1)
  });
  assert.equal(expiredTrial.status, 403);

  const pastDue = await runMiddleware(gate, {
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'past_due'
  });
  assert.equal(pastDue.status, 403);
});

test('plan flags: PDF export is a frontend flag, no lead quota exists', () => {
  assert.equal(getPlanLimits('Starter').allowPdfExport, false);
  assert.equal(getPlanLimits('Growth').allowPdfExport, true);
  assert.equal(
    hasPlanFeature(
      { subscriptionPlan: 'Growth', subscriptionStatus: 'active' },
      'allowPdfExport'
    ),
    true
  );
  // There is deliberately no maxLeads-style limit in the plan definitions.
  for (const plan of ['Starter', 'Growth', 'Enterprise']) {
    assert.equal(getPlanLimits(plan).maxLeads, undefined);
  }
});
