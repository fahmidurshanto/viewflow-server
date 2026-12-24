const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  renderTemplate,
  DEFAULT_EMAIL_SUBJECT,
  DEFAULT_EMAIL_BODY,
  DEFAULT_WHATSAPP_BODY
} = require('../utils/templateEngine');

// Reminder lead time is per-agency (0.25-168h), so the default copy must
// stay time-neutral: name the actual date/time, never assume "today".
const vars = {
  clientName: 'Sarah',
  propertyTitle: 'Sunset Villa',
  viewingDate: 'Fri, Jan 2, 2026',
  viewingTime: '02:00 PM',
  duration: '45 mins',
  location: '1 Main St, Miami',
  agencyName: 'ViewFlow Premier Real Estate',
  agentPhone: '+15550192834',
  emailSignature: 'Best regards,\nViewFlow Team'
};

test('default reminder templates render date/time and never say today', () => {
  for (const [name, template] of [
    ['email subject', DEFAULT_EMAIL_SUBJECT],
    ['email body', DEFAULT_EMAIL_BODY],
    ['whatsapp body', DEFAULT_WHATSAPP_BODY]
  ]) {
    const rendered = renderTemplate(template, vars);
    assert.ok(rendered.includes(vars.viewingDate), `${name} includes viewing date`);
    assert.ok(rendered.includes(vars.viewingTime), `${name} includes viewing time`);
    assert.doesNotMatch(rendered, /\btoday\b/i, `${name} must not assume the viewing is today`);
    assert.doesNotMatch(rendered, /\{(viewingDate|viewingTime)\}/, `${name} tokens are substituted`);
  }
});

test('seeded Settings defaults stay in sync with the template defaults', () => {
  const Settings = require('../models/Settings');
  assert.equal(
    Settings.schema.path('emailReminderSubject').defaultValue,
    DEFAULT_EMAIL_SUBJECT
  );
  // Bodies default to empty so the scheduler falls back to the neutral
  // defaults asserted above.
  assert.equal(Settings.schema.path('emailReminderBody').defaultValue, '');
  assert.equal(Settings.schema.path('whatsappReminderBody').defaultValue, '');
});
