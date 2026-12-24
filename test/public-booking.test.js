const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  stubModule, stubAuth, queryResult, withServer, request, makeApp
} = require('./helpers');

stubAuth();

const PROPERTY_ID = '507f1f77bcf86cd799439012';
let owner = null;
let settingsDoc = {};
let createdLead = null;
let emailsSent = 0;
let whatsappsSent = 0;

class LeadStub {
  constructor(data) { Object.assign(this, data); createdLead = this; }
  async save() { this._id = '507f1f77bcf86cd799439099'; return this; }
  static findOne = async () => null;
}
class ViewingStub {
  constructor(data) { Object.assign(this, data); }
  async save() { this._id = '507f1f77bcf86cd799439098'; return this; }
  static findOne = async () => null;
  static findById = () => queryResult({ _id: 'viewing-1' });
}

stubModule('models/Lead.js', LeadStub);
stubModule('models/Viewing.js', ViewingStub);
stubModule('models/Property.js', {
  findById: async () => ({
    _id: PROPERTY_ID,
    title: 'Sunny Apartment',
    type: 'Rent',
    price: 2850,
    user: 'owner-1',
    address: { street: '310 West 86th Street', city: 'New York' }
  })
});
stubModule('models/ActivityLog.js', { create: async (data) => data });
stubModule('models/Settings.js', { findOne: async () => settingsDoc });
stubModule('models/User.js', {
  findById: () => ({ select: async () => owner })
});
stubModule('services/notificationService.js', {
  sendEmail: async () => { emailsSent += 1; return { success: true, simulated: true }; },
  sendWhatsApp: async () => { whatsappsSent += 1; return { success: true, simulated: true }; }
});

const viewingsRouter = require('../routes/viewings');
const app = makeApp('/api/viewings', viewingsRouter);

const book = (base) =>
  request(base, 'POST', '/api/viewings/public-book', {
    body: {
      propertyId: PROPERTY_ID,
      name: 'Priya Nair',
      email: 'priya@example.com',
      phone: '+15556789012',
      scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    }
  });

test('public booking: Starter owner gets email but no WhatsApp; lead intent is rent', async () => {
  owner = { subscriptionPlan: 'Starter', subscriptionStatus: 'active' };
  settingsDoc = {};
  emailsSent = 0;
  whatsappsSent = 0;
  await withServer(app, async (base) => {
    const { status } = await book(base);
    assert.equal(status, 201);
  });
  assert.equal(emailsSent, 1);
  assert.equal(whatsappsSent, 0);
  assert.equal(createdLead.intent, 'rent');
  assert.equal(createdLead.budget, 2850);
});

test('public booking: Growth owner gets the WhatsApp confirmation', async () => {
  owner = { subscriptionPlan: 'Growth', subscriptionStatus: 'active' };
  settingsDoc = {};
  emailsSent = 0;
  whatsappsSent = 0;
  await withServer(app, async (base) => {
    const { status } = await book(base);
    assert.equal(status, 201);
  });
  assert.equal(emailsSent, 1);
  assert.equal(whatsappsSent, 1);
});

test('public booking: email confirmation toggle is respected', async () => {
  owner = { subscriptionPlan: 'Growth', subscriptionStatus: 'active' };
  settingsDoc = { enableEmailConfirmation: false };
  emailsSent = 0;
  whatsappsSent = 0;
  await withServer(app, async (base) => {
    const { status } = await book(base);
    assert.equal(status, 201);
  });
  assert.equal(emailsSent, 0);
  assert.equal(whatsappsSent, 1);
});

test('public booking: auto-promote toggle off keeps the lead at Enquiry', async () => {
  owner = { subscriptionPlan: 'Growth', subscriptionStatus: 'active' };
  settingsDoc = { autoPromoteLeadOnBooking: false };
  await withServer(app, async (base) => {
    const { status } = await book(base);
    assert.equal(status, 201);
  });
  assert.equal(createdLead.stage, 'Enquiry');
});
