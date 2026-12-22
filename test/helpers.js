// Shared test helpers. Tests run with the built-in node:test runner and
// need no external MongoDB: model modules are stubbed in the require cache
// before the real route handlers are loaded, so handler logic (auth,
// ownership scoping, validation) runs for real against in-memory stubs.
const path = require('path');

const repoRoot = path.join(__dirname, '..');

// Replace a repo module in the require cache before anything requires it.
const stubModule = (relativePath, exportsObject) => {
  const resolved = require.resolve(path.join(repoRoot, relativePath));
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: exportsObject
  };
  return exportsObject;
};

// Fake `protect` for handler tests: identity comes from test headers.
// (The real protect middleware is tested separately in auth.test.js.)
const fakeProtect = (req, res, next) => {
  const userId = req.headers['x-test-user'] || 'user-a';
  if (userId === 'none') {
    return res.status(401).json({ error: 'Not authorized, no token provided' });
  }
  req.user = {
    _id: userId,
    name: 'Test User',
    email: 'test@example.com',
    role: req.headers['x-test-role'] || 'agency_admin'
  };
  return next();
};

const stubAuth = () => stubModule('middleware/auth.js', {
  protect: fakeProtect,
  optionalAuth: (req, res, next) => next()
});

// Mongoose-query-shaped thenable: .populate().sort().limit() chains and await.
const queryResult = (value) => {
  const query = {
    populate: () => query,
    sort: () => query,
    limit: () => query,
    select: () => query,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return query;
};

const withServer = async (app, fn) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const request = async (base, method, urlPath, { headers = {}, body } = {}) => {
  const response = await fetch(base + urlPath, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: response.status, body: parsed };
};

const makeApp = (mountPath, router) => {
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use(mountPath, router);
  return app;
};

module.exports = { stubModule, stubAuth, fakeProtect, queryResult, withServer, request, makeApp };
