const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stubModule, stubAuth, queryResult, withServer, request, makeApp } = require('./helpers');

stubAuth();

const LEAD_A = '507f1f77bcf86cd799439011';
const PROPERTY_A = '507f1f77bcf86cd799439012';
const PROPERTY_B = '507f1f77bcf86cd799439013';

const store = [{
  _id: LEAD_A,
  user: 'user-a',
  name: 'Alice Lead',
  email: 'alice@example.com',
  phone: '123',
  stage: 'Enquiry',
  source: 'Website',
  save: async function () { return this; }
}];

let lastFindQuery = null;
let lastActivityQuery = null;
let createdLeadData = null;

class LeadStub {
  constructor(data) { Object.assign(this, data); }
  async save() {
    this._id = '507f1f77bcf86cd799439099';
    createdLeadData = { ...this };
    return this;
  }
  static find(query) { lastFindQuery = query; return queryResult([]); }
  static findOne(query) {
    return queryResult(store.find((l) => l._id === query._id && l.user === query.user) || null);
  }
}
stubModule('models/Lead.js', LeadStub);
stubModule('models/Property.js', {
  findOne: async (query) =>
    query._id === PROPERTY_A && query.user === 'user-a' ? { _id: PROPERTY_A, user: 'user-a' } : null
});
stubModule('models/ActivityLog.js', {
  find: (query) => { lastActivityQuery = query; return queryResult([]); },
  create: async (data) => ({ _id: 'activity-1', ...data })
});

const leadsRouter = require('../routes/leads');
const app = makeApp('/api/leads', leadsRouter);
const asA = { 'x-test-user': 'user-a' };
const asB = { 'x-test-user': 'user-b' };

test('owner can read own lead; activities are user-scoped', async () => {
  await withServer(app, async (base) => {
    const { status, body } = await request(base, 'GET', `/api/leads/${LEAD_A}`, { headers: asA });
    assert.equal(status, 200);
    assert.equal(body.lead._id, LEAD_A);
    assert.equal(lastActivityQuery.lead, LEAD_A);
    assert.equal(lastActivityQuery.user, 'user-a');
  });
});

test('another tenant cannot read the lead (404)', async () => {
  await withServer(app, async (base) => {
    const { status } = await request(base, 'GET', `/api/leads/${LEAD_A}`, { headers: asB });
    assert.equal(status, 404);
  });
});

test('unauthenticated write is rejected with 401', async () => {
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/leads', {
      headers: { 'x-test-user': 'none' },
      body: { name: 'X', email: 'x@example.com', phone: '1' }
    });
    assert.equal(status, 401);
  });
});

test('PATCH stage validates against the allow-list', async () => {
  await withServer(app, async (base) => {
    const bad = await request(base, 'PATCH', `/api/leads/${LEAD_A}/stage`, {
      headers: asA, body: { stage: 'Won' }
    });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /Invalid stage/);

    const good = await request(base, 'PATCH', `/api/leads/${LEAD_A}/stage`, {
      headers: asA, body: { stage: 'Contacted' }
    });
    assert.equal(good.status, 200);
    assert.equal(good.body.stage, 'Contacted');
    store[0].stage = 'Enquiry';
  });
});

test('search term is regex-escaped and length-capped in the query', async () => {
  await withServer(app, async (base) => {
    await request(base, 'GET', '/api/leads?search=' + encodeURIComponent('a.b*c'), { headers: asA });
    assert.equal(lastFindQuery.$and[1].$or[0].name.$regex, 'a\\.b\\*c');

    await request(base, 'GET', '/api/leads?search=' + 'a'.repeat(150), { headers: asA });
    assert.equal(lastFindQuery.$and[1].$or[0].name.$regex.length, 100);
  });
});

test('POST whitelists fields and forces the caller as owner', async () => {
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: {
        name: 'Bob', email: 'bob@example.com', phone: '555',
        user: 'user-b', subscriptionPlan: 'Enterprise', _id: 'injected'
      }
    });
    assert.equal(status, 201);
    assert.equal(createdLeadData.user, 'user-a');
    assert.equal(createdLeadData.subscriptionPlan, undefined);
    assert.notEqual(createdLeadData._id, 'injected');
  });
});

test('POST rejects interestedProperty owned by another tenant', async () => {
  await withServer(app, async (base) => {
    const foreign = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: { name: 'Bob', email: 'bob@example.com', phone: '555', interestedProperty: PROPERTY_B }
    });
    assert.equal(foreign.status, 404);

    const own = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: { name: 'Bob', email: 'bob@example.com', phone: '555', interestedProperty: PROPERTY_A }
    });
    assert.equal(own.status, 201);
    assert.equal(createdLeadData.interestedProperty, PROPERTY_A);
  });
});

test('POST accepts buy/rent intent, rejects anything else, defaults to null', async () => {
  await withServer(app, async (base) => {
    const rent = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: { name: 'Renter', email: 'r@example.com', phone: '5', intent: 'rent', budget: 2500 }
    });
    assert.equal(rent.status, 201);
    assert.equal(createdLeadData.intent, 'rent');

    const invalid = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: { name: 'Bad', email: 'b@example.com', phone: '5', intent: 'lease' }
    });
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /Invalid intent/);

    const omitted = await request(base, 'POST', '/api/leads', {
      headers: asA,
      body: { name: 'Unknown', email: 'u@example.com', phone: '5' }
    });
    assert.equal(omitted.status, 201);
    // Legacy honesty: no intent sent means unknown (null), not assumed 'buy'.
    assert.equal(createdLeadData.intent, null);
  });
});

test('PUT/PATCH update lead intent with validation and ownership', async () => {
  await withServer(app, async (base) => {
    const updated = await request(base, 'PUT', `/api/leads/${LEAD_A}`, {
      headers: asA,
      body: { intent: 'buy', budget: 450000 }
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.intent, 'buy');
    assert.equal(updated.body.budget, 450000);

    const patched = await request(base, 'PATCH', `/api/leads/${LEAD_A}`, {
      headers: asA,
      body: { intent: 'rent' }
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.intent, 'rent');

    const invalid = await request(base, 'PUT', `/api/leads/${LEAD_A}`, {
      headers: asA,
      body: { intent: 'lease' }
    });
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /Invalid intent/);

    const foreign = await request(base, 'PUT', `/api/leads/${LEAD_A}`, {
      headers: asB,
      body: { intent: 'buy' }
    });
    assert.equal(foreign.status, 404);

    // Clearing back to unknown is allowed.
    const cleared = await request(base, 'PATCH', `/api/leads/${LEAD_A}`, {
      headers: asA,
      body: { intent: null }
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.intent, null);
  });
});

test('legacy lead without intent still reads back fine', async () => {
  delete store[0].intent;
  await withServer(app, async (base) => {
    const { status, body } = await request(base, 'GET', `/api/leads/${LEAD_A}`, { headers: asA });
    assert.equal(status, 200);
    assert.equal(body.lead.intent, undefined);
    assert.equal(body.lead.name, 'Alice Lead');
  });
});
