const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const ActivityLog = require('../models/ActivityLog');
const Lead = require('../models/Lead');
const Property = require('../models/Property');
const Viewing = require('../models/Viewing');
const { protect } = require('../middleware/auth');

/**
 * GET /api/activities
 * Query parameters:
 *  - limit: number of items (default 20)
 *  - unreadOnly: boolean flag
 */
router.get('/', protect, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const unreadOnly = req.query.unreadOnly === 'true';

    const query = { user: req.user._id };

    if (unreadOnly) {
      query.isRead = { $ne: true };
    }

    const activities = await ActivityLog.find(query)
      .populate('lead', 'name email phone stage')
      .populate('property', 'title address price')
      .populate('viewing', 'scheduledDate status durationMinutes')
      .sort({ createdAt: -1 })
      .limit(limit);

    const unreadCount = await ActivityLog.countDocuments({
      user: req.user._id,
      isRead: { $ne: true }
    });

    res.json({ activities, unreadCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/activities/mark-read
 * Mark all or specific activities as read
 */
router.put('/mark-read', protect, async (req, res) => {
  try {
    const { activityIds } = req.body;
    const filter = { user: req.user._id };

    if (Array.isArray(activityIds) && activityIds.length > 0) {
      filter._id = { $in: activityIds };
    }

    await ActivityLog.updateMany(filter, { $set: { isRead: true } });
    res.json({ success: true, message: 'Activities marked as read' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/activities
 * Create custom activity/note
 */
router.post('/', protect, async (req, res) => {
  try {
    const { lead, property, viewing, type, title, note } = req.body;
    if (!note) {
      return res.status(400).json({ error: 'Activity note is required' });
    }

    // Referenced records must belong to the caller; otherwise an activity
    // could be attached to (and leak into) another tenant's records.
    const references = [
      ['Lead', Lead, lead],
      ['Property', Property, property],
      ['Viewing', Viewing, viewing]
    ];
    for (const [label, Model, id] of references) {
      if (!id) continue;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(404).json({ error: `${label} not found` });
      }
      const owned = await Model.findOne({ _id: id, user: req.user._id });
      if (!owned) {
        return res.status(404).json({ error: `${label} not found` });
      }
    }

    const activity = await ActivityLog.create({
      user: req.user._id,
      lead: lead || undefined,
      property: property || undefined,
      viewing: viewing || undefined,
      type: type || 'General',
      title: title || `${type || 'General'} Activity`,
      note,
      author: req.user.name || 'Agent',
      isRead: false
    });

    const populated = await ActivityLog.findById(activity._id)
      .populate('lead', 'name email phone stage')
      .populate('property', 'title address price');

    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
