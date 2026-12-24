const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stubModule, stubAuth, queryResult, withServer, request, makeApp } = require('./helpers');

stubAuth();

const LEAD_A = '507f1f77bcf86cd799439011';
const LEAD_B = '507f1f77bcf86cd799439021';
const PROPERTY_A = '507f1f77bcf86cd799439012';

const ownedByA = (id) => (query) =>
  query._id === id && query.user === 'user-a' ? { _id: id, user: 'user-a' } : null;

let existingViewings = [];
class ViewingStub {
  constructor(data) { Object.assign(this, data); }
  async save() { this._id = 'viewing-new'; return this; }
  static find() { return queryResult(existingViewings); }
  static findOne(query) { return Promise.resolve(ownedByA('507f1f77bcf86cd799439031')(query)); }
}

stubModule('models/Lead.js', {
  findOne: async (query) => {
    const lead = ownedByA(LEAD_A)(query);
    return lead ? { ...lead, stage: 'Enquiry', save: async function () { return this; } } : null;
  },
  findById: async () => null
});
stubModule('models/Property.js', { findOne: async (query) => ownedByA(PROPERTY_A)(query) });
stubModule('models/Viewing.js', ViewingStub);
stubModule('models/ActivityLog.js', {
  create: async (data) => ({ _id: 'activity-1', ...data }),
  findById: (id) => queryResult({ _id: id })
});
stubModule('models/Settings.js', { findOne: async () => null });
stubModule('services/notificationService.js', {
  sendEmail: async () => ({ success: true }),
  sendWhatsApp: async () => ({ success: true })
});

const activitiesRouter = require('../routes/activities');
const viewingsRouter = require('../routes/viewings');
const express = require('express');
const app = express();
app.use(express.json());
app.use('/api/activities', activitiesRouter);
app.use('/api/viewings', viewingsRouter);
const asA = { 'x-test-user': 'user-a' };

test('activity cannot reference another tenant lead (404)', async () => {
  await withServer(app, async (base) => {
    const foreign = await request(base, 'POST', '/api/activities', {
      headers: asA, body: { lead: LEAD_B, note: 'hello' }
    });
    assert.equal(foreign.status, 404);
    assert.match(foreign.body.error, /Lead not found/);

    const invalid = await request(base, 'POST', '/api/activities', {
      headers: asA, body: { property: 'not-an-id', note: 'hello' }
    });
    assert.equal(invalid.status, 404);
  });
});

test('activity with own references is created (201)', async () => {
  await withServer(app, async (base) => {
    const { status } = await request(base, 'POST', '/api/activities', {
      headers: asA, body: { lead: LEAD_A, property: PROPERTY_A, note: 'called' }
    });
    assert.equal(status, 201);

    const bare = await request(base, 'POST', '/api/activities', {
      headers: asA, body: { note: 'general note' }
    });
    assert.equal(bare.status, 201);
  });
});

test('viewing creation rejects overlap with 409, allows adjacent slot', async () => {
  existingViewings = [{
    _id: 'viewing-1',
    scheduledDate: new Date('2026-01-01T10:00:00.000Z'),
    durationMinutes: 45,
    status: 'Scheduled',
    property: { title: 'Villa' }
  }];
  await withServer(app, async (base) => {
    const overlap = await request(base, 'POST', '/api/viewings', {
      headers: asA,
      body: { property: PROPERTY_A, lead: LEAD_A, scheduledDate: '2026-01-01T10:30:00.000Z', durationMinutes: 45 }
    });
    assert.equal(overlap.status, 409);

    const adjacent = await request(base, 'POST', '/api/viewings', {
      headers: asA,
      body: { property: PROPERTY_A, lead: LEAD_A, scheduledDate: '2026-01-01T10:45:00.000Z', durationMinutes: 45 }
    });
    assert.equal(adjacent.status, 201);
  });
});

test('viewing creation rejects another tenant lead or property (404)', async () => {
  existingViewings = [];
  await withServer(app, async (base) => {
    const foreignLead = await request(base, 'POST', '/api/viewings', {
      headers: asA,
      body: {
        property: PROPERTY_A,
        lead: LEAD_B,
        scheduledDate: '2026-01-02T10:00:00.000Z',
        durationMinutes: 45
      }
    });
    assert.equal(foreignLead.status, 404);
    assert.match(foreignLead.body.error, /Lead not found/);

    const foreignProperty = await request(base, 'POST', '/api/viewings', {
      headers: asA,
      body: {
        property: '507f1f77bcf86cd799439013',
        lead: LEAD_A,
        scheduledDate: '2026-01-02T10:00:00.000Z',
        durationMinutes: 45
      }
    });
    assert.equal(foreignProperty.status, 404);
    assert.match(foreignProperty.body.error, /Property not found/);
  });
});
