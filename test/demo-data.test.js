const { test } = require('node:test');
const assert = require('node:assert/strict');
const Lead = require('../models/Lead');
const {
  demoProperties,
  demoLeads,
  demoViewings,
  demoActivities
} = require('../services/demoData');

test('lead intent: optional, null by default, enum-validated', async () => {
  const legacy = new Lead({
    name: 'Legacy Lead',
    email: 'legacy@example.com',
    phone: '123'
  });
  // No fake 'buy' default: unknown stays null and still validates/serializes.
  assert.equal(legacy.intent, null);
  await legacy.validate();
  assert.equal(JSON.parse(JSON.stringify(legacy)).intent, null);

  const rent = new Lead({
    name: 'Rent Lead',
    email: 'rent@example.com',
    phone: '123',
    intent: 'rent',
    budget: 2500
  });
  await rent.validate();
  assert.equal(rent.intent, 'rent');

  const invalid = new Lead({
    name: 'Bad Lead',
    email: 'bad@example.com',
    phone: '123',
    intent: 'lease'
  });
  await assert.rejects(() => invalid.validate(), /intent/);
});

test('demo leads: buy/rent mix with budgets that match the intent', () => {
  const properties = demoProperties('user-1').map((p, i) => ({ ...p, _id: `p${i}` }));
  const leads = demoLeads('user-1', properties);
  const buy = leads.filter((l) => l.intent === 'buy');
  const rent = leads.filter((l) => l.intent === 'rent');
  assert.ok(buy.length >= 3, 'several buy leads');
  assert.ok(rent.length >= 2, 'several rent leads');
  assert.equal(buy.length + rent.length, leads.length, 'every demo lead has an intent');
  for (const lead of rent) assert.ok(lead.budget < 10000, `${lead.name} rent budget is monthly-sized`);
  for (const lead of buy) assert.ok(lead.budget >= 100000, `${lead.name} buy budget is price-sized`);
});

test('demo viewings: spread across days/times, one completed in the past', () => {
  const properties = demoProperties('user-1').map((p, i) => ({ ...p, _id: `p${i}` }));
  const leads = demoLeads('user-1', properties).map((l, i) => ({ ...l, _id: `l${i}` }));
  const viewings = demoViewings('user-1', properties, leads);
  assert.ok(viewings.length >= 5);

  const timesOfDay = viewings.map(
    (v) => `${v.scheduledDate.getHours()}:${String(v.scheduledDate.getMinutes()).padStart(2, '0')}`
  );
  assert.equal(new Set(timesOfDay).size, timesOfDay.length, 'no identical viewing times');

  const now = Date.now();
  const upcoming = viewings.filter(
    (v) => v.status === 'Scheduled' && v.scheduledDate.getTime() > now
  );
  const completed = viewings.filter(
    (v) => v.status === 'Completed' && v.scheduledDate.getTime() < now
  );
  assert.ok(upcoming.length >= 4, 'at least four upcoming viewings');
  assert.equal(completed.length, 1, 'one completed past viewing');
  assert.ok(completed[0].reminderSent, 'completed viewing already reminded');
});

test('demo activities: unread count is a deliberate subset of the list', () => {
  const properties = demoProperties('user-1').map((p, i) => ({ ...p, _id: `p${i}` }));
  const leads = demoLeads('user-1', properties).map((l, i) => ({ ...l, _id: `l${i}` }));
  const activities = demoActivities('user-1', leads);
  const unread = activities.filter((a) => !a.isRead);
  assert.equal(activities.length, 6);
  assert.equal(unread.length, 3);
  for (const activity of activities) {
    assert.ok(activity.title, 'every activity has a title');
    assert.ok(activity.lead, 'every activity references a lead');
  }
});
