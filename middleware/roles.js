// Role gate for genuinely admin-only endpoints.
//
// User roles (models/User.js): 'agent' (default for self-registered users)
// and 'agency_admin' (seeded demo account / manually promoted owners).
// Almost every route in this API is per-tenant and owner-scoped, so it stays
// open to both roles; requireRole is applied only where an action is
// destructive/admin-only (currently the demo-data reset endpoints).
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Not authorized, no token provided' });
  }
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({
      error: `This action requires one of the following roles: ${roles.join(', ')}`
    });
  }
  return next();
};

module.exports = { requireRole };
