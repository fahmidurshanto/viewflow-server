const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

const signToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d'
  });
};

// Cross-site deployments (e.g. frontend on Vercel, API on another domain)
// need SameSite=None + Secure. Treat an https FRONTEND_URL as production too,
// so a missing NODE_ENV on the host cannot silently break login cookies.
// Local http dev keeps Lax/non-secure so localhost keeps working.
const isCrossSiteProduction = () =>
  process.env.NODE_ENV === 'production' ||
  (process.env.FRONTEND_URL || '').startsWith('https://');

const sendTokenResponse = (user, statusCode, res) => {
  const token = signToken(user._id);
  const crossSite = isCrossSiteProduction();

  // HttpOnly Cookie Options
  const cookieOptions = {
    httpOnly: true,
    expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    sameSite: crossSite ? 'none' : 'lax',
    secure: crossSite
  };

  res
    .status(statusCode)
    .cookie('viewflow_token', token, cookieOptions)
    .json({
      success: true,
      token, // Also provided for backwards compatibility if needed
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        agencyName: user.agencyName,
        phone: user.phone,
        role: user.role,
        // Report the stored values as-is: plan/trial are set explicitly at
        // registration (and changed only via Stripe), never granted here.
        subscriptionPlan: user.subscriptionPlan,
        subscriptionBillingCycle: user.subscriptionBillingCycle,
        subscriptionStatus: user.subscriptionStatus,
        trialStartedAt: user.trialStartedAt,
        trialEndsAt: user.trialEndsAt
      }
    });
};

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, agencyName, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(400).json({ error: 'Email already registered. Please sign in.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      agencyName: agencyName || 'Independent Real Estate Agency',
      phone: phone || '',
      // Explicit server-side defaults for a new account: Growth plan on a
      // 30-day trial. Clients cannot choose plan/status/role at register;
      // plan changes happen only through Stripe (see routes/payment.js).
      role: 'agent',
      subscriptionPlan: 'Growth',
      subscriptionBillingCycle: 'monthly',
      subscriptionStatus: 'trial',
      trialStartedAt: new Date(),
      trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    });

    sendTokenResponse(user, 201, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Please provide email and password' });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials. User not found.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid credentials. Password incorrect.' });
    }

    sendTokenResponse(user, 200, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// LOGOUT (/api/auth/logout)
router.post('/logout', (req, res) => {
  const crossSite = isCrossSiteProduction();
  res.cookie('viewflow_token', '', {
    httpOnly: true,
    expires: new Date(0),
    sameSite: crossSite ? 'none' : 'lax',
    secure: crossSite
  });
  res.json({ success: true, message: 'Logged out successfully' });
});

// GET CURRENT USER (/api/auth/me)
router.get('/me', protect, async (req, res) => {
  res.json({
    user: req.user
  });
});

module.exports = router;
