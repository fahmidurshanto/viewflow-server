// Demo fixtures shared by seed.js and the reset-demo endpoints, so there is
// exactly one definition of the demo dataset.
const crypto = require('crypto');
const Property = require('../models/Property');
const Lead = require('../models/Lead');
const Viewing = require('../models/Viewing');
const Task = require('../models/Task');
const ActivityLog = require('../models/ActivityLog');

const DEMO_USER_EMAIL = 'agent@viewflow.demo';

// Demo reset is opt-in and never available in production: it deletes and
// recreates the caller's data, so it must not be reachable by default.
const isDemoResetEnabled = (env = process.env) =>
  env.ENABLE_DEMO_RESET === 'true' && env.NODE_ENV !== 'production';

// Seeding creates a known demo account, so it is refused in production.
const assertSeedAllowed = (env = process.env) => {
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to seed demo data with NODE_ENV=production. ' +
      'Seed only a dev/demo database, and delete the demo account before any production use.'
    );
  }
};

// Demo password comes from SEED_DEMO_PASSWORD when set; otherwise a random
// one is generated and returned so the caller can print it exactly once.
// There is deliberately no hardcoded/default demo password.
const resolveDemoPassword = (env = process.env) => {
  if (env.SEED_DEMO_PASSWORD) {
    return { password: env.SEED_DEMO_PASSWORD, generated: false };
  }
  return { password: crypto.randomBytes(18).toString('base64url'), generated: true };
};

const demoProperties = (userId) => [
  {
    user: userId,
    title: 'Modern Waterfront Luxury Villa',
    description: 'Breathtaking 4-bedroom villa with panoramic bay views, private pool, and smart home automation.',
    price: 850000,
    type: 'Sale',
    propertyType: 'Villa',
    status: 'Available',
    address: { street: '124 Marina Boulevard', city: 'Miami', state: 'FL', zipCode: '33101' },
    specs: { bedrooms: 4, bathrooms: 3, areaSqFt: 3400 },
    images: ['https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=1200&q=80'],
    featured: true
  },
  {
    user: userId,
    title: 'Penthouse Apartment in Financial District',
    description: 'Exquisite 2-bed penthouse with 12ft floor-to-ceiling windows and direct skyline views.',
    price: 3600,
    type: 'Rent',
    propertyType: 'Apartment',
    status: 'Under Offer',
    address: { street: '45 Wall Street, Apt 38A', city: 'New York', state: 'NY', zipCode: '10005' },
    specs: { bedrooms: 2, bathrooms: 2, areaSqFt: 1550 },
    images: ['https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80'],
    featured: true
  },
  {
    user: userId,
    title: 'Charming Suburban Family Home',
    description: 'Quiet neighborhood home featuring a spacious backyard, modern kitchen, and garage for 2 cars.',
    price: 495000,
    type: 'Sale',
    propertyType: 'House',
    status: 'Available',
    address: { street: '782 Maple Ridge Lane', city: 'Austin', state: 'TX', zipCode: '78704' },
    specs: { bedrooms: 3, bathrooms: 2, areaSqFt: 2200 },
    images: ['https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1200&q=80'],
    featured: false
  },
  {
    user: userId,
    title: 'Downtown Tech Loft & Studio',
    description: 'Industrial chic loft with brick accent walls, high ceilings, and walk-to-work location.',
    price: 2400,
    type: 'Rent',
    propertyType: 'Studio',
    status: 'Sold/Let',
    address: { street: '210 King Street', city: 'San Francisco', state: 'CA', zipCode: '94107' },
    specs: { bedrooms: 1, bathrooms: 1, areaSqFt: 980 },
    images: ['https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'],
    featured: false
  }
];

const demoLeads = (userId, properties) => [
  {
    user: userId,
    name: 'Sarah Jenkins',
    email: 'sarah.j@example.com',
    phone: '+1 (555) 234-5678',
    stage: 'Viewing',
    budget: 900000,
    preferredLocation: 'Miami, FL',
    interestedProperty: properties[0]._id,
    notes: 'Pre-approved mortgage. Wants close to international schools.',
    source: 'Website'
  },
  {
    user: userId,
    name: 'Michael Chang',
    email: 'm.chang@example.com',
    phone: '+1 (555) 876-5432',
    stage: 'Offer',
    budget: 3800,
    preferredLocation: 'New York, NY',
    interestedProperty: properties[1]._id,
    notes: 'Submitted offer of $3,500/month for 18-month lease.',
    source: 'Portal'
  },
  {
    user: userId,
    name: 'David & Emma Vance',
    email: 'vance.family@example.com',
    phone: '+1 (555) 345-6789',
    stage: 'Contacted',
    budget: 520000,
    preferredLocation: 'Austin, TX',
    interestedProperty: properties[2]._id,
    notes: 'Requested virtual tour video and neighborhood crime stats.',
    source: 'Referral'
  },
  {
    user: userId,
    name: 'Robert Sterling',
    email: 'robert@sterlingholdings.com',
    phone: '+1 (555) 901-2345',
    stage: 'Enquiry',
    budget: 1200000,
    preferredLocation: 'Miami Bay',
    interestedProperty: properties[0]._id,
    notes: 'Investor looking for high rental yield property.',
    source: 'Walk-in'
  }
];

const demoSchedule = () => {
  const today = new Date();
  const tomorrow10am = new Date(today);
  tomorrow10am.setDate(tomorrow10am.getDate() + 1);
  tomorrow10am.setHours(10, 0, 0, 0);
  const dayAfter2pm = new Date(today);
  dayAfter2pm.setDate(dayAfter2pm.getDate() + 2);
  dayAfter2pm.setHours(14, 0, 0, 0);
  return { today, tomorrow10am, dayAfter2pm };
};

const demoViewings = (userId, properties, leads) => {
  const { tomorrow10am, dayAfter2pm } = demoSchedule();
  return [
    {
      user: userId,
      property: properties[0]._id,
      lead: leads[0]._id,
      scheduledDate: tomorrow10am,
      durationMinutes: 45,
      status: 'Scheduled',
      notes: 'First time viewing with client'
    },
    {
      user: userId,
      property: properties[2]._id,
      lead: leads[2]._id,
      scheduledDate: dayAfter2pm,
      durationMinutes: 45,
      status: 'Scheduled',
      notes: 'Second viewing, bringing their contractor'
    }
  ];
};

const demoTasks = (userId, properties, leads) => {
  const { today, tomorrow10am, dayAfter2pm } = demoSchedule();
  return [
    {
      user: userId,
      title: 'Send HOA documents to Sarah Jenkins',
      dueDate: tomorrow10am,
      priority: 'High',
      status: 'Pending',
      relatedLead: leads[0]._id,
      relatedProperty: properties[0]._id
    },
    {
      user: userId,
      title: 'Review Counter-offer with Landlord for Apt 38A',
      dueDate: today,
      priority: 'High',
      status: 'In Progress',
      relatedLead: leads[1]._id,
      relatedProperty: properties[1]._id
    },
    {
      user: userId,
      title: 'Confirm Austin Viewing with David & Emma',
      dueDate: dayAfter2pm,
      priority: 'Medium',
      status: 'Pending',
      relatedLead: leads[2]._id,
      relatedProperty: properties[2]._id
    }
  ];
};

const demoActivities = (userId, leads) => [
  {
    user: userId,
    lead: leads[0]._id,
    type: 'Call',
    note: 'Initial phone call to qualify budget ($900k) and timeline. Confirmed Viewing for tomorrow 10:00 AM.',
    author: 'Lead Agent'
  },
  {
    user: userId,
    lead: leads[1]._id,
    type: 'Stage Changed',
    note: 'Moved to "Offer" stage after receiving written intent to lease.',
    author: 'Lead Agent'
  }
];

// Delete ONLY the given user's demo-owned collections and recreate the demo
// dataset for them. Callers are responsible for gating (see
// isDemoResetEnabled / assertSeedAllowed).
const resetDemoDataForUser = async (userId) => {
  const filter = { user: userId };
  await Promise.all([
    Property.deleteMany(filter),
    Lead.deleteMany(filter),
    Viewing.deleteMany(filter),
    Task.deleteMany(filter),
    ActivityLog.deleteMany(filter)
  ]);

  const properties = await Property.insertMany(demoProperties(userId));
  const leads = await Lead.insertMany(demoLeads(userId, properties));
  const viewings = await Viewing.insertMany(demoViewings(userId, properties, leads));
  const tasks = await Task.insertMany(demoTasks(userId, properties, leads));
  const activities = await ActivityLog.insertMany(demoActivities(userId, leads));

  return { properties, leads, viewings, tasks, activities };
};

module.exports = {
  DEMO_USER_EMAIL,
  isDemoResetEnabled,
  assertSeedAllowed,
  resolveDemoPassword,
  demoProperties,
  demoLeads,
  demoViewings,
  demoTasks,
  demoActivities,
  resetDemoDataForUser
};
