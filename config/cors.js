// Credentialed CORS origin policy.
//
// Allowed origins, in order:
//   1. No Origin header at all (curl, health checks, server-to-server).
//   2. Exact origins configured in FRONTEND_URL (the primary frontend) or
//      CORS_ORIGINS (comma-separated extras, e.g. a preview deployment).
//   3. http(s)://localhost, http(s)://127.0.0.1 or http(s)://[::1] on ANY
//      port, but ONLY when NODE_ENV is not "production" (local dev).
//
// There is deliberately no wildcard: credentialed CORS with cookies must
// never reflect arbitrary origins, and a "*" entry in the env lists is
// ignored rather than honoured. In production, localhost is rejected
// unless it is explicitly listed in FRONTEND_URL / CORS_ORIGINS.

const normalizeOrigin = (origin) =>
  typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : '';

const parseOriginList = (value) =>
  String(value || '')
    .split(',')
    .map(normalizeOrigin)
    .filter((origin) => origin && origin !== '*');

const getConfiguredOrigins = (env = process.env) => [
  ...parseOriginList(env.FRONTEND_URL),
  ...parseOriginList(env.CORS_ORIGINS)
];

// The single primary frontend origin (for Stripe redirect URLs). FRONTEND_URL
// is meant to hold one origin; if a comma list sneaks in, the first entry
// wins instead of producing a broken redirect URL.
const getPrimaryFrontendUrl = (env = process.env) =>
  parseOriginList(env.FRONTEND_URL)[0] || 'http://localhost:3000';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1']);

const isLocalDevOrigin = (origin) => {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      LOCAL_HOSTNAMES.has(url.hostname)
    );
  } catch {
    return false;
  }
};

const isOriginAllowed = (origin, env = process.env) => {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (getConfiguredOrigins(env).includes(normalized)) return true;
  if (env.NODE_ENV !== 'production' && isLocalDevOrigin(normalized)) return true;
  return false;
};

const buildCorsOptions = (env = process.env) => ({
  origin(origin, callback) {
    // callback(null, false) simply omits CORS headers; the browser blocks
    // the response. No error is thrown, so non-browser clients still work.
    callback(null, isOriginAllowed(origin, env));
  },
  credentials: true
});

module.exports = {
  normalizeOrigin,
  parseOriginList,
  getConfiguredOrigins,
  getPrimaryFrontendUrl,
  isLocalDevOrigin,
  isOriginAllowed,
  buildCorsOptions
};
