const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isOriginAllowed,
  buildCorsOptions,
  getPrimaryFrontendUrl
} = require('../config/cors');

const devEnv = {
  NODE_ENV: 'development',
  FRONTEND_URL: 'http://localhost:3000'
};
const prodEnv = {
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://viewflow.example.com',
  CORS_ORIGINS: 'https://preview.example.com, https://staging.example.com/'
};

test('local dev: localhost and 127.0.0.1 on any port are allowed', () => {
  assert.equal(isOriginAllowed('http://localhost:3000', devEnv), true);
  assert.equal(isOriginAllowed('http://localhost:3100', devEnv), true);
  assert.equal(isOriginAllowed('http://127.0.0.1:3100', devEnv), true);
  assert.equal(isOriginAllowed('https://localhost:8443', devEnv), true);
});

test('production: configured FRONTEND_URL and CORS_ORIGINS entries allowed', () => {
  assert.equal(isOriginAllowed('https://viewflow.example.com', prodEnv), true);
  assert.equal(isOriginAllowed('https://preview.example.com', prodEnv), true);
  // Trailing slash in the env list is normalized away.
  assert.equal(isOriginAllowed('https://staging.example.com', prodEnv), true);
});

test('production: localhost is rejected unless explicitly configured', () => {
  assert.equal(isOriginAllowed('http://localhost:3000', prodEnv), false);
  assert.equal(isOriginAllowed('http://127.0.0.1:3100', prodEnv), false);
  const explicit = { ...prodEnv, CORS_ORIGINS: 'http://localhost:3100' };
  assert.equal(isOriginAllowed('http://localhost:3100', explicit), true);
  assert.equal(isOriginAllowed('http://localhost:3000', explicit), false);
});

test('random origins and wildcard-ish hosts are rejected, even in dev', () => {
  assert.equal(isOriginAllowed('https://evil.example.com', devEnv), false);
  assert.equal(isOriginAllowed('https://anything.vercel.app', prodEnv), false);
  assert.equal(isOriginAllowed('http://localhost.evil.example.com', devEnv), false);
  assert.equal(isOriginAllowed('not a url', devEnv), false);
  // A "*" env entry is ignored, never honoured as a credentialed wildcard.
  const star = { NODE_ENV: 'production', FRONTEND_URL: '*', CORS_ORIGINS: '*' };
  assert.equal(isOriginAllowed('https://evil.example.com', star), false);
});

test('no-Origin requests (curl / health checks) are allowed', () => {
  assert.equal(isOriginAllowed(undefined, prodEnv), true);
  assert.equal(isOriginAllowed('', prodEnv), true);
});

test('buildCorsOptions is credentialed and delegates to the policy', async () => {
  const options = buildCorsOptions(prodEnv);
  assert.equal(options.credentials, true);
  const check = (origin) =>
    new Promise((resolve) => options.origin(origin, (err, allowed) => resolve(allowed)));
  assert.equal(await check('https://viewflow.example.com'), true);
  assert.equal(await check('http://localhost:3000'), false);
  assert.equal(await check(undefined), true);
});

test('primary frontend URL is a single origin for Stripe redirects', () => {
  assert.equal(getPrimaryFrontendUrl(prodEnv), 'https://viewflow.example.com');
  assert.equal(
    getPrimaryFrontendUrl({ FRONTEND_URL: 'https://a.example.com,https://b.example.com' }),
    'https://a.example.com'
  );
  assert.equal(getPrimaryFrontendUrl({}), 'http://localhost:3000');
});
