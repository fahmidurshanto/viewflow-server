// Pure validation helpers shared by routes, boot checks and tests.
// No database or environment access here so they can be unit-tested directly.

const LEAD_STAGES = ['Enquiry', 'Contacted', 'Viewing', 'Offer', 'Closed'];

const isValidLeadStage = (stage) => LEAD_STAGES.includes(stage);

// Whether the lead wants to buy or rent. Optional: legacy leads created
// before this field existed keep intent === null (unknown) instead of
// being silently labelled as buyers.
const LEAD_INTENTS = ['buy', 'rent'];

const isValidLeadIntent = (intent) => LEAD_INTENTS.includes(intent);

// Escape user input before using it as a MongoDB $regex pattern so search
// text is matched literally (no regex injection / ReDoS via crafted input).
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const MAX_SEARCH_LENGTH = 100;

const sanitizeSearchTerm = (value) =>
  escapeRegExp(String(value).slice(0, MAX_SEARCH_LENGTH));

// Placeholder / well-known values that must never be used as a real secret,
// even if they happen to be long enough.
const PLACEHOLDER_SECRET_PATTERNS = [
  /replace[-_ ]?with/i,
  /change[-_ ]?me/i,
  /your[-_ ]?(jwt[-_ ]?)?secret/i,
  /placeholder/i,
  /example/i,
  /super[-_ ]?secret/i,
  /jwt[-_ ]?secret/i,
  /viewflow/i,
  /demo/i,
  /default/i,
  /password/i
];

const MIN_JWT_SECRET_LENGTH = 32;

// Returns an error message when the secret is unusable, otherwise null.
const validateJwtSecret = (secret) => {
  if (!secret) {
    return 'JWT_SECRET is not set';
  }
  if (String(secret).length < MIN_JWT_SECRET_LENGTH) {
    return `JWT_SECRET is too short (minimum ${MIN_JWT_SECRET_LENGTH} characters)`;
  }
  if (PLACEHOLDER_SECRET_PATTERNS.some((pattern) => pattern.test(secret))) {
    return 'JWT_SECRET is a placeholder or well-known value';
  }
  return null;
};

// Find an existing viewing that overlaps [start, start + durationMinutes).
// Only active bookings (Scheduled/Confirmed) block a slot; a viewing that
// ends exactly when the new one starts (or vice versa) is not a conflict.
const findViewingConflict = (viewings, start, durationMinutes) => {
  const startMs = new Date(start).getTime();
  const endMs = startMs + (Number(durationMinutes) || 45) * 60000;
  return (viewings || []).find((viewing) => {
    if (viewing.status && !['Scheduled', 'Confirmed'].includes(viewing.status)) {
      return false;
    }
    const existingStart = new Date(viewing.scheduledDate).getTime();
    const existingEnd = existingStart + (viewing.durationMinutes || 45) * 60000;
    return startMs < existingEnd && endMs > existingStart;
  });
};

module.exports = {
  LEAD_STAGES,
  isValidLeadStage,
  LEAD_INTENTS,
  isValidLeadIntent,
  escapeRegExp,
  MAX_SEARCH_LENGTH,
  sanitizeSearchTerm,
  MIN_JWT_SECRET_LENGTH,
  validateJwtSecret,
  findViewingConflict
};
