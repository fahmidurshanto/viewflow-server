const { test } = require('node:test');
const assert = require('node:assert/strict');
const { queryResult } = require('./helpers');
const {
  normalizeReminderHoursBefore,
  isReminderDue,
  selectDueViewings,
  processDueReminders
} = require('../services/scheduler');

const NOW = new Date('2026-01-01T00:00:00.000Z');
const inHours = (hours) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

const growthOwner = (id) => ({
  _id: id,
  subscriptionPlan: 'Growth',
  subscriptionStatus: 'active'
});

const makeViewing = (overrides = {}) => ({
  _id: overrides._id || 'viewing-1',
  user: growthOwner('owner-a'),
  lead: { name: 'Lead', email: 'lead@example.com', phone: '+15550001111' },
  property: { title: 'Villa', address: { street: '1 Main St', city: 'Miami' } },
  scheduledDate: inHours(1),
  durationMinutes: 45,
  status: 'Scheduled',
  reminderSent: false,
  save: async function () { return this; },
  ...overrides
});

test('reminder lead time is clamped to 0.25-168 hours, default 2', () => {
  assert.equal(normalizeReminderHoursBefore(2), 2);
  assert.equal(normalizeReminderHoursBefore(0.5), 0.5);
  assert.equal(normalizeReminderHoursBefore(0), 0.25);
  assert.equal(normalizeReminderHoursBefore(10000), 168);
  assert.equal(normalizeReminderHoursBefore(undefined), 2);
  assert.equal(normalizeReminderHoursBefore('soon'), 2);
});

test('per-agency lead times: 2h vs 24h vs 0.5h agencies', () => {
  const viewings = [
    // Agency A (2h lead): viewing in 1h -> due; viewing in 3h -> not yet.
    makeViewing({ _id: 'a-due', user: growthOwner('owner-a'), scheduledDate: inHours(1) }),
    makeViewing({ _id: 'a-early', user: growthOwner('owner-a'), scheduledDate: inHours(3) }),
    // Agency B (24h lead): viewing in 12h -> due already.
    makeViewing({ _id: 'b-due', user: growthOwner('owner-b'), scheduledDate: inHours(12) }),
    // Agency C (0.5h lead): viewing in 2h -> not due; in 20min -> due.
    makeViewing({ _id: 'c-early', user: growthOwner('owner-c'), scheduledDate: inHours(2) }),
    makeViewing({ _id: 'c-due', user: growthOwner('owner-c'), scheduledDate: inHours(1 / 3) })
  ];
  const settings = new Map([
    ['owner-a', { reminderHoursBefore: 2 }],
    ['owner-b', { reminderHoursBefore: 24 }],
    ['owner-c', { reminderHoursBefore: 0.5 }]
  ]);
  const dueIds = selectDueViewings(viewings, settings, NOW).map((e) => e.viewing._id);
  assert.deepEqual(dueIds.sort(), ['a-due', 'b-due', 'c-due']);
});

test('already-sent, past and cancelled viewings are never due', () => {
  const settings = { reminderHoursBefore: 24 };
  assert.equal(isReminderDue(makeViewing({ reminderSent: true }), settings, NOW), false);
  assert.equal(isReminderDue(makeViewing({ scheduledDate: inHours(-1) }), settings, NOW), false);
  assert.equal(isReminderDue(makeViewing({ status: 'Cancelled' }), settings, NOW), false);
  assert.equal(isReminderDue(makeViewing({ status: 'Completed' }), settings, NOW), false);
  // Exactly at the lead-time boundary counts as due.
  assert.equal(
    isReminderDue(makeViewing({ scheduledDate: inHours(2) }), { reminderHoursBefore: 2 }, NOW),
    true
  );
});

test('disabled channels and WhatsApp plan gating shape the channels', () => {
  const select = (viewing, settings) =>
    selectDueViewings([viewing], new Map([['owner-a', settings]]), NOW)[0];

  const both = select(makeViewing(), { reminderHoursBefore: 2 });
  assert.deepEqual(both.channels, { email: true, whatsapp: true });

  const emailOff = select(makeViewing(), {
    reminderHoursBefore: 2,
    enableEmailReminder: false
  });
  assert.deepEqual(emailOff.channels, { email: false, whatsapp: true });

  const whatsappOff = select(makeViewing(), {
    reminderHoursBefore: 2,
    enableWhatsAppReminder: false
  });
  assert.deepEqual(whatsappOff.channels, { email: true, whatsapp: false });

  // Starter plan: WhatsApp is gated off server-side, email still sends.
  const starter = select(
    makeViewing({
      user: { _id: 'owner-a', subscriptionPlan: 'Starter', subscriptionStatus: 'active' }
    }),
    { reminderHoursBefore: 2 }
  );
  assert.deepEqual(starter.channels, { email: true, whatsapp: false });

  // Expired Growth trial loses WhatsApp until they subscribe.
  const expiredTrial = select(
    makeViewing({
      user: {
        _id: 'owner-a',
        subscriptionPlan: 'Growth',
        subscriptionStatus: 'trial',
        trialEndsAt: inHours(-24)
      }
    }),
    { reminderHoursBefore: 2 }
  );
  assert.deepEqual(expiredTrial.channels, { email: true, whatsapp: false });
});

const runPass = (viewings, settingsByOwner, senders) =>
  processDueReminders({
    now: NOW,
    ViewingModel: { find: () => queryResult(viewings) },
    SettingsModel: {
      findOne: async ({ user }) => settingsByOwner[user] || null
    },
    sendEmailFn: senders.email,
    sendWhatsAppFn: senders.whatsapp
  });

test('processDueReminders sends once, marks reminderSent, never resends', async () => {
  const viewing = makeViewing();
  let emails = 0;
  let whatsapps = 0;
  const senders = {
    email: async () => { emails += 1; return { success: true, simulated: true }; },
    whatsapp: async () => { whatsapps += 1; return { success: true, simulated: true }; }
  };
  const settings = { 'owner-a': { reminderHoursBefore: 2 } };

  const first = await runPass([viewing], settings, senders);
  assert.deepEqual(first, { candidates: 1, due: 1, sent: 1, skippedNoChannel: 0, failed: 0 });
  assert.equal(viewing.reminderSent, true);
  assert.equal(emails, 1);
  assert.equal(whatsapps, 1);

  // Second pass over the same viewing: dedupe flag stops a resend.
  const second = await runPass([viewing], settings, senders);
  assert.equal(second.due, 0);
  assert.equal(second.sent, 0);
  assert.equal(emails, 1);
  assert.equal(whatsapps, 1);
});

test('all channels disabled: skipped without marking sent', async () => {
  const viewing = makeViewing();
  const summary = await runPass(
    [viewing],
    {
      'owner-a': {
        reminderHoursBefore: 2,
        enableEmailReminder: false,
        enableWhatsAppReminder: false
      }
    },
    {
      email: async () => { throw new Error('must not send'); },
      whatsapp: async () => { throw new Error('must not send'); }
    }
  );
  assert.equal(summary.skippedNoChannel, 1);
  assert.equal(summary.sent, 0);
  assert.equal(viewing.reminderSent, false);
});

test('provider failure leaves reminderSent false for the next pass', async () => {
  const viewing = makeViewing();
  const summary = await runPass(
    [viewing],
    { 'owner-a': { reminderHoursBefore: 2 } },
    {
      email: async () => ({ success: false, error: 'SMTP down' }),
      whatsapp: async () => ({ success: false, error: 'API down' })
    }
  );
  assert.equal(summary.failed, 1);
  assert.equal(viewing.reminderSent, false);
});
