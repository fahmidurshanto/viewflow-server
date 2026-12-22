process.env.JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { stubModule, withServer, request, makeApp } = require('./helpers');

// Stub the User model before loading the real auth middleware/routes.
// No MongoDB is connected in this process, which is exactly the DB-down
// condition protect must answer with 503 (not a demo-user fallback).
let createdUserData = null;
stubModule('models/User.js', {
  findOne: async () => null,
  findById: () => ({ select: async () => null }),
  create: async (data) => {
    createdUserData = data;
    return { _id: 'user-new', ...data };
  }
});

const { protect } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const authRouter = require('../routes/auth');

const mockRes = () => {
  const res = { statusCode: null, payload: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.payload = payload; return res; };
  return res;
};

test('protect returns 401 when no token is provided', async () => {
  const res = mockRes();
  let nextCalled = false;
  await protect({ cookies: {}, headers: {} }, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('protect returns 401 for an invalid token', async () => {
  const res = mockRes();
  await protect(
    { cookies: {}, headers: { authorization: 'Bearer not-a-real-token' } },
    res,
    () => assert.fail('next must not be called')
  );
  assert.equal(res.statusCode, 401);
});

test('protect returns 503 (no demo fallback) when the DB is down', async () => {
  const token = jwt.sign({ id: 'user-1' }, process.env.JWT_SECRET);
  const req = { cookies: {}, headers: { authorization: `Bearer ${token}` } };
  const res = mockRes();
  await protect(req, res, () => assert.fail('next must not be called'));
  assert.equal(res.statusCode, 503);
  assert.equal(req.user, undefined, 'must not invent a demo user');
});

test('requireRole allows listed roles and rejects others', () => {
  const gate = requireRole('agency_admin');

  let res = mockRes();
  let nextCalled = false;
  gate({ user: { role: 'agency_admin' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  res = mockRes();
  gate({ user: { role: 'agent' } }, res, () => assert.fail('agent must be rejected'));
  assert.equal(res.statusCode, 403);

  res = mockRes();
  gate({}, res, () => assert.fail('anonymous must be rejected'));
  assert.equal(res.statusCode, 401);
});

test('register sets Growth trial explicitly server-side', async () => {
  const app = makeApp('/api/auth', authRouter);
  await withServer(app, async (base) => {
    const before = Date.now();
    const { status, body } = await request(base, 'POST', '/api/auth/register', {
      body: {
        name: 'New Agent',
        email: 'new@example.com',
        password: 'secret123',
        // Client attempts to pick its own plan/role must be ignored.
        subscriptionPlan: 'Enterprise',
        subscriptionStatus: 'active',
        role: 'agency_admin'
      }
    });
    assert.equal(status, 201);
    assert.equal(createdUserData.subscriptionPlan, 'Growth');
    assert.equal(createdUserData.subscriptionBillingCycle, 'monthly');
    assert.equal(createdUserData.subscriptionStatus, 'trial');
    assert.equal(createdUserData.role, 'agent');
    const trialMs = new Date(createdUserData.trialEndsAt) - before;
    assert.ok(trialMs > 29 * 24 * 60 * 60 * 1000 && trialMs <= 30 * 24 * 60 * 60 * 1000 + 5000);
    assert.notEqual(createdUserData.password, 'secret123', 'password is hashed');
    assert.equal(body.user.subscriptionPlan, 'Growth');
    assert.equal(body.user.subscriptionStatus, 'trial');
  });
});
