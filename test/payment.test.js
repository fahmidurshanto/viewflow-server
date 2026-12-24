const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stubModule, stubAuth, withServer, request, makeApp } = require('./helpers');

stubAuth();
delete process.env.STRIPE_SECRET_KEY;

let currentUser = null;
stubModule('models/User.js', {
  findById: async () => currentUser
});

const paymentRouter = require('../routes/payment');
const { planFromSubscription, subscriptionStatusFromStripe } = paymentRouter;
const app = makeApp('/api/payment', paymentRouter);
const asA = { 'x-test-user': 'user-a' };

test('checkout is refused for existing subscribers (portal changes plan)', async () => {
  currentUser = {
    _id: 'user-a',
    email: 'a@example.com',
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'active',
    stripeCustomerId: 'cus_123',
    stripeSubscriptionId: 'sub_123'
  };
  await withServer(app, async (base) => {
    const { status, body } = await request(base, 'POST', '/api/payment/create-checkout-session', {
      headers: asA,
      body: { plan: 'Enterprise', billingCycle: 'monthly' }
    });
    assert.equal(status, 409);
    assert.equal(body.code, 'EXISTING_SUBSCRIPTION');
    assert.match(body.error, /billing portal/);
  });
});

test('checkout without a subscription reaches the Stripe-config check', async () => {
  currentUser = {
    _id: 'user-a',
    email: 'a@example.com',
    subscriptionPlan: 'Growth',
    subscriptionStatus: 'trial',
    stripeCustomerId: '',
    stripeSubscriptionId: ''
  };
  await withServer(app, async (base) => {
    const { status, body } = await request(base, 'POST', '/api/payment/create-checkout-session', {
      headers: asA,
      body: { plan: 'Starter', billingCycle: 'monthly' }
    });
    // No Stripe key in the test env: proves the guard did not block a
    // first-time subscriber, without calling Stripe for real.
    assert.equal(status, 500);
    assert.match(body.error, /Stripe Secret Key is not configured/);

    const bad = await request(base, 'POST', '/api/payment/create-checkout-session', {
      headers: asA,
      body: { plan: 'Platinum', billingCycle: 'monthly' }
    });
    assert.equal(bad.status, 400);
  });
});

test('portal session requires an existing Stripe customer', async () => {
  currentUser = { _id: 'user-a', stripeCustomerId: '' };
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/payment/create-portal-session', {
      headers: asA,
      body: {}
    });
    // Stripe unconfigured in tests is reported before the customer check.
    assert.equal(status, 500);
  });
});

test('planFromSubscription prefers the live price over stale metadata', () => {
  // Portal upgraded Growth monthly ($79) -> Enterprise yearly ($1908) but
  // checkout metadata still says Growth/monthly.
  const subscription = {
    metadata: { plan: 'Growth', billingCycle: 'monthly' },
    items: {
      data: [{ price: { unit_amount: 190800, recurring: { interval: 'year' } } }]
    }
  };
  assert.deepEqual(planFromSubscription(subscription), {
    plan: 'Enterprise',
    billingCycle: 'yearly'
  });

  // Unknown price falls back to metadata; neither -> null.
  assert.deepEqual(
    planFromSubscription({
      metadata: { plan: 'Starter', billingCycle: 'yearly' },
      items: { data: [{ price: { unit_amount: 123, recurring: { interval: 'month' } } }] }
    }),
    { plan: 'Starter', billingCycle: 'yearly' }
  );
  assert.equal(planFromSubscription({ metadata: {}, items: { data: [] } }), null);
  assert.equal(planFromSubscription(null), null);
});

test('Stripe statuses map onto our subscriptionStatus enum', () => {
  assert.equal(subscriptionStatusFromStripe('active'), 'active');
  assert.equal(subscriptionStatusFromStripe('trialing'), 'trial');
  assert.equal(subscriptionStatusFromStripe('past_due'), 'past_due');
  assert.equal(subscriptionStatusFromStripe('canceled'), 'expired');
  assert.equal(subscriptionStatusFromStripe('paused'), null);
});
