// Demo data seeder — the single seed path for this server: `npm run seed`.
//
// Safety rules:
// - Refuses to run when NODE_ENV=production.
// - The demo account password comes from SEED_DEMO_PASSWORD, or is
//   crypto-random generated and printed once below. There is no hardcoded
//   or default demo password.
// - Only the demo account's data (plus legacy unowned seed records) is
//   cleared; other tenants' data is left untouched.
// - Delete the demo account (agent@viewflow.demo) and its data before any
//   production use. Never seed a production database.
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Property = require('./models/Property');
const Lead = require('./models/Lead');
const Viewing = require('./models/Viewing');
const Task = require('./models/Task');
const ActivityLog = require('./models/ActivityLog');
const {
  DEMO_USER_EMAIL,
  assertSeedAllowed,
  resolveDemoPassword,
  resetDemoDataForUser
} = require('./services/demoData');

dotenv.config();

const seedData = async () => {
  // Throws (and we exit non-zero) in production, before connecting.
  assertSeedAllowed();

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/viewflow');
  console.log('🌱 Connected to MongoDB for seeding...');

  const { password, generated } = resolveDemoPassword();
  const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(10));

  // Create or refresh the demo account. It is an agency_admin so the
  // demo-only admin endpoints (reset-demo) work for it in dev.
  let demoUser = await User.findOne({ email: DEMO_USER_EMAIL });
  if (demoUser) {
    demoUser.password = hashedPassword;
    demoUser.role = 'agency_admin';
    demoUser.subscriptionPlan = 'Growth';
    demoUser.subscriptionStatus = 'active';
    await demoUser.save();
  } else {
    demoUser = await User.create({
      name: 'Demo Agent',
      email: DEMO_USER_EMAIL,
      password: hashedPassword,
      agencyName: 'ViewFlow Premier Estates',
      role: 'agency_admin',
      subscriptionPlan: 'Growth',
      subscriptionBillingCycle: 'monthly',
      subscriptionStatus: 'active'
    });
  }

  // Clear legacy unowned records left by the old seeder (user: null also
  // matches documents with no user field). Other tenants are untouched.
  const unowned = { user: null };
  await Promise.all([
    Property.deleteMany(unowned),
    Lead.deleteMany(unowned),
    Viewing.deleteMany(unowned),
    Task.deleteMany(unowned),
    ActivityLog.deleteMany(unowned)
  ]);

  const { properties, leads, viewings, tasks, activities } =
    await resetDemoDataForUser(demoUser._id);

  console.log(`✅ Seeded ${properties.length} properties, ${leads.length} leads, ` +
    `${viewings.length} viewings, ${tasks.length} tasks, ${activities.length} activities`);
  console.log(`👤 Demo account: ${DEMO_USER_EMAIL}`);
  if (generated) {
    console.log(`🔑 Demo password (generated, shown once — save it now): ${password}`);
  } else {
    console.log('🔑 Demo password: value of SEED_DEMO_PASSWORD (not printed)');
  }
  console.log('⚠️  Delete this demo account before any production use.');
};

if (require.main === module) {
  seedData()
    .then(async () => {
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('❌ Seeding failed:', err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = { seedData };
