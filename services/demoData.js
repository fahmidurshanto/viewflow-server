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
  },
  {
    user: userId,
    title: 'Sunny Two-Bedroom Apartment near Central Park',
    description: 'Bright corner apartment with park views, in-unit laundry and a 24-hour doorman.',
    price: 2850,
    type: 'Rent',
    propertyType: 'Apartment',
    status: 'Available',
    address: { street: '310 West 86th Street, Apt 7C', city: 'New York', state: 'NY', zipCode: '10024' },
    specs: { bedrooms: 2, bathrooms: 1, areaSqFt: 1050 },
    images: ['https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1200&q=80'],
    featured: false
  },
  {
    user: userId,
    title: 'Brick Townhouse with Private Garden',
    description: 'Three-storey townhouse with a landscaped garden, renovated kitchen and finished basement.',
    price: 625000,
    type: 'Sale',
    propertyType: 'House',
    status: 'Sold/Let',
    address: { street: '18 Willow Court', city: 'Chicago', state: 'IL', zipCode: '60614' },
    specs: { bedrooms: 4, bathrooms: 3, areaSqFt: 2600 },
    images: ['https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=1200&q=80'],
    featured: false
  }
];

// Lead intent is explicit: 'buy' budgets are purchase prices, 'rent'
// budgets are monthly rent. The mix below keeps the two apart so pipeline
// totals never add rent to sale value.
const demoLeads = (userId, properties) => [
  {
    user: userId,
    name: 'Sarah Jenkins',
    email: 'sarah.j@example.com',
    phone: '+1 (555) 234-5678',
    stage: 'Viewing',
    intent: 'buy',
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
    intent: 'rent',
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
    stage: 'Viewing',
    intent: 'buy',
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
    intent: 'buy',
    budget: 1200000,
    preferredLocation: 'Miami Bay',
    interestedProperty: properties[0]._id,
    notes: 'Investor looking for high rental yield property.',
    source: 'Walk-in'
  },
  {
    user: userId,
    name: 'Priya Nair',
    email: 'priya.nair@example.com',
    phone: '+1 (555) 678-9012',
    stage: 'Viewing',
    intent: 'rent',
    budget: 2900,
    preferredLocation: 'Upper West Side, NY',
    interestedProperty: properties[4]._id,
    notes: 'Relocating for work; wants a 12-month lease from next month.',
    source: 'Website'
  },
  {
    user: userId,
    name: 'James Okafor',
    email: 'j.okafor@example.com',
    phone: '+1 (555) 456-7890',
    stage: 'Contacted',
    intent: 'rent',
    budget: 2700,
    preferredLocation: 'New York, NY',
    interestedProperty: properties[4]._id,
    notes: 'Asked about parking and whether pets are allowed.',
    source: 'Direct Call'
  },
  {
    user: userId,
    name: 'Elena Petrova',
    email: 'elena.p@example.com',
    phone: '+1 (555) 789-0123',
    stage: 'Closed',
    intent: 'buy',
    budget: 635000,
    preferredLocation: 'Chicago, IL',
    interestedProperty: properties[5]._id,
    notes: 'Completed purchase of the Willow Court townhouse.',
    source: 'Referral'
  }
];

// Relative schedule with a realistic spread of days and times of day
// (server-local wall clock, stored as UTC by MongoDB) — not every viewing
// at the same minute. One completed viewing sits in the past.
const demoSchedule = (now = new Date()) => {
  const at = (dayOffset, hour, minute) => {
    const date = new Date(now);
    date.setDate(date.getDate() + dayOffset);
    date.setHours(hour, minute, 0, 0);
    return date;
  };
  return {
    today: now,
    completedYesterday: at(-1, 15, 0),
    tomorrowMorning: at(1, 9, 30),
    tomorrowAfternoon: at(1, 13, 30),
    dayAfterLateMorning: at(2, 11, 0),
    inThreeDaysAfternoon: at(3, 16, 0),
    inFourDaysEvening: at(4, 17, 45)
  };
};

const demoViewings = (userId, properties, leads) => {
  const schedule = demoSchedule();
  return [
    {
      user: userId,
      property: properties[5]._id,
      lead: leads[6]._id,
      scheduledDate: schedule.completedYesterday,
      durationMinutes: 60,
      status: 'Completed',
      reminderSent: true,
      feedback: { rating: 5, comments: 'Loved the garden; offer followed the same day.', interestedInOffer: true }
    },
    {
      user: userId,
      property: properties[0]._id,
      lead: leads[0]._id,
      scheduledDate: schedule.tomorrowMorning,
      durationMinutes: 45,
      status: 'Scheduled',
      reminderSent: false
    },
    {
      user: userId,
      property: properties[4]._id,
      lead: leads[4]._id,
      scheduledDate: schedule.tomorrowAfternoon,
      durationMinutes: 30,
      status: 'Scheduled',
      reminderSent: false
    },
    {
      user: userId,
      property: properties[2]._id,
      lead: leads[2]._id,
      scheduledDate: schedule.dayAfterLateMorning,
      durationMinutes: 45,
      status: 'Scheduled',
      reminderSent: false
    },
    {
      user: userId,
      property: properties[1]._id,
      lead: leads[1]._id,
      scheduledDate: schedule.inThreeDaysAfternoon,
      durationMinutes: 45,
      status: 'Scheduled',
      reminderSent: false
    }
  ];
};

const demoTasks = (userId, properties, leads) => {
  const schedule = demoSchedule();
  return [
    {
      user: userId,
      title: 'Send HOA documents to Sarah Jenkins',
      dueDate: schedule.tomorrowMorning,
      priority: 'High',
      status: 'Pending',
      relatedLead: leads[0]._id,
      relatedProperty: properties[0]._id
    },
    {
      user: userId,
      title: 'Review counter-offer with landlord for Apt 38A',
      dueDate: schedule.today,
      priority: 'High',
      status: 'In Progress',
      relatedLead: leads[1]._id,
      relatedProperty: properties[1]._id
    },
    {
      user: userId,
      title: 'Confirm Austin viewing with David & Emma',
      dueDate: schedule.dayAfterLateMorning,
      priority: 'Medium',
      status: 'Pending',
      relatedLead: leads[2]._id,
      relatedProperty: properties[2]._id
    },
    {
      user: userId,
      title: 'Send lease application form to Priya Nair',
      dueDate: schedule.inFourDaysEvening,
      priority: 'Medium',
      status: 'Pending',
      relatedLead: leads[4]._id,
      relatedProperty: properties[4]._id
    }
  ];
};

// Activity feed / notifications: a deliberate unread/read mix (3 unread of
// 6) so the notification badge matches the unread items in the list.
const demoActivities = (userId, leads) => [
  {
    user: userId,
    lead: leads[0]._id,
    type: 'Call',
    title: 'Qualification call',
    note: 'Initial phone call to qualify budget ($900k) and timeline. Confirmed viewing for tomorrow 9:30 AM.',
    author: 'Lead Agent',
    isRead: false
  },
  {
    user: userId,
    lead: leads[1]._id,
    type: 'Stage Changed',
    title: 'Pipeline Stage Updated',
    note: 'Moved to "Offer" stage after receiving written intent to lease at $3,500/month.',
    author: 'Lead Agent',
    isRead: false
  },
  {
    user: userId,
    lead: leads[4]._id,
    type: 'Viewing Booked',
    title: 'New Viewing Scheduled',
    note: 'Priya Nair booked the Central Park apartment for tomorrow 1:30 PM.',
    author: 'Client (Portal)',
    isRead: false
  },
  {
    user: userId,
    lead: leads[2]._id,
    type: 'Email',
    title: 'Virtual tour sent',
    note: 'Sent the Austin family home virtual tour video and neighborhood stats.',
    author: 'Lead Agent',
    isRead: true
  },
  {
    user: userId,
    lead: leads[6]._id,
    type: 'Viewing Completed',
    title: 'Viewing marked as Completed',
    note: 'Elena Petrova rated the townhouse viewing 5/5; purchase has since closed.',
    author: 'Lead Agent',
    isRead: true
  },
  {
    user: userId,
    lead: leads[3]._id,
    type: 'General',
    title: 'New enquiry',
    note: 'Robert Sterling enquired about the waterfront villa as a rental-yield investment.',
    author: 'Lead Agent',
    isRead: true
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
  demoSchedule,
  demoViewings,
  demoTasks,
  demoActivities,
  resetDemoDataForUser
};
