const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stubModule, stubAuth, queryResult, withServer, request } = require('./helpers');

stubAuth();

const deleteCalls = [];
const modelStub = (name, extra = {}) => ({
  countDocuments: async () => 0,
  deleteMany: async (filter) => { deleteCalls.push([name, filter]); return {}; },
  insertMany: async (docs) => docs.map((doc, i) => ({ _id: `${name}-${i}`, ...doc })),
  find: () => queryResult([]),
  findOne: async () => null,
  ...extra
});

let aggregatePipeline = null;
stubModule('models/Property.js', modelStub('Property', {
  countDocuments: async (filter) => (filter.status ? 1 : 3)
}));
stubModule('models/Lead.js', modelStub('Lead', {
  countDocuments: async () => 4,
  aggregate: async (pipeline) => {
    aggregatePipeline = pipeline;
    return [{ _id: 'Enquiry', count: 2 }, { _id: 'Closed', count: 1 }, { _id: 'Offer', count: 1 }];
  }
}));
stubModule('models/Viewing.js', modelStub('Viewing'));
stubModule('models/Task.js', modelStub('Task'));
stubModule('models/ActivityLog.js', modelStub('ActivityLog'));
stubModule('models/Settings.js', modelStub('Settings'));
stubModule('models/User.js', modelStub('User'));
stubModule('services/notificationService.js', {
  sendEmail: async () => ({ success: true }),
  sendWhatsApp: async () => ({ success: true })
});

const analyticsRouter = require('../routes/analytics');
const settingsRouter = require('../routes/settings');
const express = require('express');
const app = express();
app.use(express.json());
app.use('/api/analytics', analyticsRouter);
app.use('/api/settings', settingsRouter);

const admin = { 'x-test-user': '507f1f77bcf86cd799439011', 'x-test-role': 'agency_admin' };
const agent = { 'x-test-user': '507f1f77bcf86cd799439011', 'x-test-role': 'agent' };

test('dashboard uses one $group aggregation for lead stages', async () => {
  await withServer(app, async (base) => {
    const { status, body } = await request(base, 'GET', '/api/analytics', { headers: admin });
    assert.equal(status, 200);
    assert.deepEqual(body.leadsByStage, {
      Enquiry: 2, Contacted: 0, Viewing: 0, Offer: 1, Closed: 1
    });
    assert.equal(body.metrics.totalLeads, 4);
    assert.equal(body.metrics.conversionRate, 50);
    assert.equal(aggregatePipeline[1].$group._id, '$stage');
    assert.equal(String(aggregatePipeline[0].$match.user), admin['x-test-user']);
  });
});

test('reset-demo is disabled by default and in production', async () => {
  delete process.env.ENABLE_DEMO_RESET;
  delete process.env.NODE_ENV;
  await withServer(app, async (base) => {
    for (const path of ['/api/analytics/reset-demo', '/api/settings/reset-demo']) {
      const { status } = await request(base, 'POST', path, { headers: admin, body: {} });
      assert.equal(status, 403, path);
    }
  });

  process.env.ENABLE_DEMO_RESET = 'true';
  process.env.NODE_ENV = 'production';
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/analytics/reset-demo', { headers: admin, body: {} });
    assert.equal(status, 403);
  });
  delete process.env.NODE_ENV;
});

test('reset-demo requires agency_admin even when enabled', async () => {
  process.env.ENABLE_DEMO_RESET = 'true';
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/analytics/reset-demo', { headers: agent, body: {} });
    assert.equal(status, 403);
  });
});

test('reset-demo works for agency_admin when explicitly enabled', async () => {
  process.env.ENABLE_DEMO_RESET = 'true';
  delete process.env.NODE_ENV;
  deleteCalls.length = 0;
  await withServer(app, async (base) => {
    const analytics = await request(base, 'POST', '/api/analytics/reset-demo', { headers: admin, body: {} });
    assert.equal(analytics.status, 200);
    const settings = await request(base, 'POST', '/api/settings/reset-demo', { headers: admin, body: {} });
    assert.equal(settings.status, 200);
  });
  // Every delete is scoped to the calling user only.
  assert.ok(deleteCalls.length >= 10);
  for (const [, filter] of deleteCalls) {
    assert.equal(filter.user, admin['x-test-user']);
  }
  delete process.env.ENABLE_DEMO_RESET;
});
