const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  LEAD_STAGES,
  isValidLeadStage,
  escapeRegExp,
  sanitizeSearchTerm,
  validateJwtSecret,
  findViewingConflict
} = require('../utils/validation');
const {
  isDemoResetEnabled,
  assertSeedAllowed,
  resolveDemoPassword
} = require('../services/demoData');

test('lead stage allow-list', () => {
  assert.deepEqual(LEAD_STAGES, ['Enquiry', 'Contacted', 'Viewing', 'Offer', 'Closed']);
  for (const stage of LEAD_STAGES) assert.equal(isValidLeadStage(stage), true);
  assert.equal(isValidLeadStage('Won'), false);
  assert.equal(isValidLeadStage(''), false);
  assert.equal(isValidLeadStage(undefined), false);
  assert.equal(isValidLeadStage({ $ne: null }), false);
});

test('escapeRegExp makes search text literal', () => {
  assert.equal(escapeRegExp('a.b*c(d)'), 'a\\.b\\*c\\(d\\)');
  assert.equal(escapeRegExp('.*'), '\\.\\*');
  assert.equal(escapeRegExp('plain text'), 'plain text');
  // The escaped pattern matches the literal string, not a regex expansion.
  assert.equal(new RegExp(escapeRegExp('a.c')).test('abc'), false);
  assert.equal(new RegExp(escapeRegExp('a.c')).test('a.c'), true);
});

test('sanitizeSearchTerm caps input at 100 characters', () => {
  assert.equal(sanitizeSearchTerm('a'.repeat(150)).length, 100);
  assert.equal(sanitizeSearchTerm('short'), 'short');
});

test('validateJwtSecret rejects missing, short and placeholder secrets', () => {
  assert.match(validateJwtSecret(undefined), /not set/);
  assert.match(validateJwtSecret(''), /not set/);
  assert.match(validateJwtSecret('short-secret'), /too short/);
  assert.match(validateJwtSecret('replace-with-a-long-random-secret-value'), /placeholder/);
  assert.match(validateJwtSecret('your_jwt_secret_here_0123456789abcdef'), /placeholder/);
  assert.equal(validateJwtSecret('a'.repeat(32)), null);
  assert.equal(validateJwtSecret('0123456789abcdef0123456789abcdef0123456789abcdef'), null);
});

const at = (time) => new Date(`2026-01-01T${time}:00.000Z`);

test('findViewingConflict detects overlaps and ignores adjacent/cancelled', () => {
  const existing = [{ scheduledDate: at('10:00'), durationMinutes: 45, status: 'Scheduled' }];
  assert.ok(findViewingConflict(existing, at('10:30'), 45), 'starts inside existing');
  assert.ok(findViewingConflict(existing, at('09:30'), 45), 'ends inside existing');
  assert.ok(findViewingConflict(existing, at('10:00'), 45), 'same slot');
  assert.equal(findViewingConflict(existing, at('10:45'), 45), undefined, 'adjacent after is free');
  assert.equal(findViewingConflict(existing, at('09:15'), 45), undefined, 'adjacent before is free');
  assert.equal(findViewingConflict(existing, at('12:00'), 45), undefined);
  const cancelled = [{ scheduledDate: at('10:00'), durationMinutes: 45, status: 'Cancelled' }];
  assert.equal(findViewingConflict(cancelled, at('10:00'), 45), undefined, 'cancelled does not block');
  assert.equal(findViewingConflict([], at('10:00'), 45), undefined);
});

test('demo reset requires explicit opt-in and non-production', () => {
  assert.equal(isDemoResetEnabled({}), false);
  assert.equal(isDemoResetEnabled({ ENABLE_DEMO_RESET: 'false' }), false);
  assert.equal(isDemoResetEnabled({ ENABLE_DEMO_RESET: 'true' }), true);
  assert.equal(isDemoResetEnabled({ ENABLE_DEMO_RESET: 'true', NODE_ENV: 'production' }), false);
});

test('seed is refused in production', () => {
  assert.throws(() => assertSeedAllowed({ NODE_ENV: 'production' }), /Refusing to seed/);
  assert.doesNotThrow(() => assertSeedAllowed({ NODE_ENV: 'development' }));
  assert.doesNotThrow(() => assertSeedAllowed({}));
});

test('demo password comes from env or is generated, never a default', () => {
  const fromEnv = resolveDemoPassword({ SEED_DEMO_PASSWORD: 'chosen-by-operator' });
  assert.deepEqual(fromEnv, { password: 'chosen-by-operator', generated: false });
  const generated = resolveDemoPassword({});
  assert.equal(generated.generated, true);
  assert.ok(generated.password.length >= 20);
  assert.notEqual(generated.password, resolveDemoPassword({}).password, 'random each time');
});
