// Boot behaviour: the real index.js, required as an app (no DB connection,
// no listener) and spawned as a process for secret-rejection checks.
process.env.VIEWFLOW_NO_LISTEN = '1';
process.env.JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');
const { withServer, request } = require('./helpers');

const repoRoot = path.join(__dirname, '..');

test('server refuses to boot with a short JWT_SECRET', () => {
  const result = spawnSync(process.execPath, ['index.js'], {
    cwd: repoRoot,
    env: { ...process.env, JWT_SECRET: 'short' },
    encoding: 'utf8',
    timeout: 15000
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /JWT_SECRET is too short/);
});

test('server refuses to boot with the .env.example placeholder secret', () => {
  const result = spawnSync(process.execPath, ['index.js'], {
    cwd: repoRoot,
    env: { ...process.env, JWT_SECRET: 'replace-with-a-long-random-secret' },
    encoding: 'utf8',
    timeout: 15000
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /placeholder/);
});

test('app exports without listening; health is public, writes need auth', async () => {
  const app = require('../index');
  assert.equal(typeof app, 'function');
  await withServer(app, async (base) => {
    const health = await request(base, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'online');

    for (const [method, urlPath] of [
      ['POST', '/api/leads'],
      ['POST', '/api/activities'],
      ['PUT', '/api/settings'],
      ['POST', '/api/properties'],
      ['POST', '/api/viewings'],
      ['POST', '/api/analytics/reset-demo']
    ]) {
      const { status } = await request(base, method, urlPath, { body: {} });
      assert.equal(status, 401, `${method} ${urlPath} must require auth`);
    }
  });
});
