const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const dotenv = require('dotenv');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const initReminderScheduler = require('./services/scheduler');
const { validateJwtSecret } = require('./utils/validation');

dotenv.config();

// JWT_SECRET is required: never sign or verify tokens with a missing,
// short, placeholder or otherwise well-known fallback value.
const jwtSecretError = validateJwtSecret(process.env.JWT_SECRET);
if (jwtSecretError) {
  console.error(`FATAL: ${jwtSecretError}. Generate a strong secret (see .env.example), set JWT_SECRET in viewflow-server/.env and restart.`);
  process.exit(1);
}

const app = express();

// Security Headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Express 5 compatible NoSQL Injection Sanitization
const sanitizeNoSQL = (obj) => {
  if (obj && typeof obj === 'object') {
    for (const key of Object.keys(obj)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete obj[key];
      } else if (typeof obj[key] === 'object') {
        sanitizeNoSQL(obj[key]);
      }
    }
  }
};

app.use((req, res, next) => {
  if (req.body) sanitizeNoSQL(req.body);
  if (req.params) sanitizeNoSQL(req.params);
  next();
});

// General API Rate Limiting (500 requests per 15 minutes)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again after 15 minutes' }
});
app.use('/api', generalLimiter);

// Strict Rate Limiting for Auth Endpoints (15 attempts per 15 minutes to prevent brute-force)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again after 15 minutes' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Public Booking Rate Limiting (anti-spam)
const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking requests from this network. Please try again later.' }
});
app.use('/api/viewings/public-book', bookingLimiter);

// Middlewares
// Allow the configured frontend origin(s), local dev, and Vercel
// production/preview deployments. FRONTEND_URL may hold a comma-separated
// list; set it to the exact Vercel domain once known.
const configuredOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
const allowedOrigins = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...configuredOrigins
]);
const vercelOriginPattern = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i;

app.use(cors({
  origin(origin, callback) {
    // Non-browser clients (curl, health checks) send no Origin header.
    if (!origin || allowedOrigins.has(origin.replace(/\/$/, '')) || vercelOriginPattern.test(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true
}));

// Stripe webhook requires raw body buffer for signature verification
app.use('/api/payment/webhook', express.raw({ type: 'application/json' }));

app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());


// Base API route
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    system: 'ViewFlow Real Estate CRM Server',
    timestamp: new Date().toISOString()
  });
});

// Pure Cloud Uploads active (No local disk serving)

// App Routes
app.use('/api/upload', require('./routes/upload'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/payment', require('./routes/payment'));
app.use('/api/properties', require('./routes/properties'));
app.use('/api/leads', require('./routes/leads'));
app.use('/api/viewings', require('./routes/viewings'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/activities', require('./routes/activities'));

const PORT = process.env.PORT || 5000;

// Start listening immediately unless tests opt out. Do NOT gate this on
// require.main === module: Passenger loads the startup file through its
// node-loader (require), so require.main is the loader, not this file, and
// a require.main check would never listen (spawn handshake timeout).
// Tests set VIEWFLOW_NO_LISTEN=1 before requiring the app.
if (process.env.VIEWFLOW_NO_LISTEN !== "1") {
  app.listen(PORT, () => {
    console.log(`🚀 ViewFlow API server running on port ${PORT}`);
  });
  // DB connect + scheduler after listen so boot never blocks the handshake.
  connectDB();
  initReminderScheduler();
}

module.exports = app;
