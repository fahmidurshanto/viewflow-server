const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Property = require('../models/Property');
const Lead = require('../models/Lead');
const Viewing = require('../models/Viewing');
const Task = require('../models/Task');
const { protect } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { LEAD_STAGES } = require('../utils/validation');
const { isDemoResetEnabled, resetDemoDataForUser } = require('../services/demoData');

router.get('/', protect, async (req, res) => {
  try {
    const userFilter = { user: req.user._id };

    // All counts/queries run in parallel; lead stages come from a single
    // $group aggregation instead of one countDocuments per stage.
    const [
      totalProperties,
      availableProperties,
      soldProperties,
      totalLeads,
      stageGroups,
      totalViewings,
      completedViewings,
      upcomingViewings,
      pendingTasks
    ] = await Promise.all([
      Property.countDocuments(userFilter),
      Property.countDocuments({ ...userFilter, status: 'Available' }),
      Property.countDocuments({ ...userFilter, status: 'Sold/Let' }),
      Lead.countDocuments(userFilter),
      Lead.aggregate([
        { $match: { user: new mongoose.Types.ObjectId(req.user._id) } },
        { $group: { _id: '$stage', count: { $sum: 1 } } }
      ]),
      Viewing.countDocuments(userFilter),
      Viewing.countDocuments({ ...userFilter, status: 'Completed' }),
      Viewing.find({
        ...userFilter,
        scheduledDate: { $gte: new Date() },
        status: 'Scheduled'
      })
        .populate('property', 'title address price')
        .populate('lead', 'name phone email')
        .sort({ scheduledDate: 1 })
        .limit(5),
      Task.find({ ...userFilter, status: { $ne: 'Completed' } })
        .sort({ dueDate: 1 })
        .limit(5)
    ]);

    const leadsByStage = Object.fromEntries(LEAD_STAGES.map((stage) => [stage, 0]));
    for (const group of stageGroups) {
      if (group._id in leadsByStage) leadsByStage[group._id] = group.count;
    }

    const convertedLeads = (leadsByStage.Offer || 0) + (leadsByStage.Closed || 0);
    const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

    return res.json({
      metrics: {
        totalProperties,
        availableProperties,
        soldProperties,
        totalLeads,
        totalViewings,
        completedViewings,
        conversionRate
      },
      leadsByStage,
      upcomingViewings,
      pendingTasks
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// RESET DEMO DATA (agency_admin only, opt-in via ENABLE_DEMO_RESET=true,
// never in production — see services/demoData.js)
router.post('/reset-demo', protect, requireRole('agency_admin'), async (req, res) => {
  try {
    if (!isDemoResetEnabled()) {
      return res.status(403).json({
        error: 'Demo reset is disabled. Set ENABLE_DEMO_RESET=true in a non-production environment to enable it.'
      });
    }
    await resetDemoDataForUser(req.user._id);
    res.json({ success: true, message: 'Demo data has been refreshed for your account.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
