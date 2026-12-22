const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  // 1. Check HttpOnly Cookie first (Most secure)
  if (req.cookies && req.cookies.viewflow_token) {
    token = req.cookies.viewflow_token;
  }
  // 2. Fallback to Authorization Bearer header
  else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ error: 'Not authorized, no token provided' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Token verification failed: ' + err.message });
  }

  // Never invent a fallback/demo user when the database is unreachable:
  // a valid token alone does not prove the account still exists.
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database unavailable, please try again shortly' });
  }

  try {
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ error: 'User not found or token invalid' });
    }
    req.user = user;
  } catch (err) {
    return res.status(503).json({ error: 'Database unavailable, please try again shortly' });
  }
  return next();
};

const optionalAuth = async (req, res, next) => {
  let token;
  if (req.cookies && req.cookies.viewflow_token) {
    token = req.cookies.viewflow_token;
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (token && mongoose.connection.readyState === 1) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      if (user) req.user = user;
    } catch (e) {
      // Ignore invalid token on optional routes
    }
  }
  next();
};

module.exports = { protect, optionalAuth };
