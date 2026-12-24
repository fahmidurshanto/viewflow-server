const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Lead = require('../models/Lead');
const Property = require('../models/Property');
const ActivityLog = require('../models/ActivityLog');
const { protect } = require('../middleware/auth');
const {
  LEAD_STAGES,
  isValidLeadStage,
  LEAD_INTENTS,
  isValidLeadIntent,
  sanitizeSearchTerm
} = require('../utils/validation');

// GET all leads (Protected - tenant isolated)
router.get('/', protect, async (req, res) => {
  try {
    const { stage, search } = req.query;
    let query = { user: req.user._id };
    if (stage) query.stage = stage;
    if (search) {
      // Literal substring search: escape regex metacharacters and cap the
      // term length so crafted input cannot inject a pattern.
      const term = sanitizeSearchTerm(search);
      query.$and = [
        { user: req.user._id },
        {
          $or: [
            { name: { $regex: term, $options: 'i' } },
            { email: { $regex: term, $options: 'i' } },
            { phone: { $regex: term, $options: 'i' } }
          ]
        }
      ];
      delete query.user;
    }
    const leads = await Lead.find(query).populate('interestedProperty').sort({ updatedAt: -1 });
    res.json(leads);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single lead with activities (Protected - ownership verified)
router.get('/:id', protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Lead not found' });
    }
    const lead = await Lead.findOne({ _id: req.params.id, user: req.user._id }).populate('interestedProperty');
    if (!lead) return res.status(404).json({ error: 'Lead not found or access denied' });
    const activities = await ActivityLog.find({ lead: lead._id, user: req.user._id }).sort({ createdAt: -1 });
    res.json({ lead, activities });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE lead (Protected)
router.post('/', protect, async (req, res) => {
  try {
    // Whitelist assignable fields: never spread req.body into the model
    // (that would let callers set owner/tenant or other internal fields).
    const {
      name, email, phone, stage, intent, budget,
      preferredLocation, interestedProperty, notes, source
    } = req.body;
    if (stage !== undefined && !isValidLeadStage(stage)) {
      return res.status(400).json({ error: `Invalid stage. Allowed stages: ${LEAD_STAGES.join(', ')}` });
    }
    // intent is optional (legacy leads have none); when sent it must be
    // 'buy' or 'rent' — null explicitly clears it back to unknown.
    if (intent !== undefined && intent !== null && !isValidLeadIntent(intent)) {
      return res.status(400).json({ error: `Invalid intent. Allowed intents: ${LEAD_INTENTS.join(', ')}` });
    }
    let propertyId = null;
    if (interestedProperty) {
      if (!mongoose.isValidObjectId(interestedProperty)) {
        return res.status(404).json({ error: 'Interested property not found' });
      }
      const property = await Property.findOne({ _id: interestedProperty, user: req.user._id });
      if (!property) {
        return res.status(404).json({ error: 'Interested property not found' });
      }
      propertyId = property._id;
    }
    const leadData = {
      name,
      email,
      phone,
      stage,
      intent: intent === undefined ? null : intent,
      budget,
      preferredLocation,
      interestedProperty: propertyId,
      notes,
      source,
      user: req.user._id
    };
    const lead = new Lead(leadData);
    const saved = await lead.save();
    await ActivityLog.create({
      lead: saved._id,
      user: req.user._id,
      type: 'General',
      note: `Lead created from source: ${saved.source || 'Website'}`
    });
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// UPDATE lead (Protected - ownership verified). Whitelisted partial update;
// PUT and PATCH behave the same, matching the other resources. The stage
// endpoint below stays for pipeline drag-and-drop (it logs the move).
const updateLead = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Lead not found' });
    }
    const {
      name, email, phone, stage, intent, budget,
      preferredLocation, interestedProperty, notes, source
    } = req.body;
    if (stage !== undefined && !isValidLeadStage(stage)) {
      return res.status(400).json({ error: `Invalid stage. Allowed stages: ${LEAD_STAGES.join(', ')}` });
    }
    if (intent !== undefined && intent !== null && !isValidLeadIntent(intent)) {
      return res.status(400).json({ error: `Invalid intent. Allowed intents: ${LEAD_INTENTS.join(', ')}` });
    }

    const lead = await Lead.findOne({ _id: req.params.id, user: req.user._id });
    if (!lead) return res.status(404).json({ error: 'Lead not found or access denied' });

    if (interestedProperty !== undefined) {
      if (!interestedProperty) {
        lead.interestedProperty = null;
      } else {
        if (!mongoose.isValidObjectId(interestedProperty)) {
          return res.status(404).json({ error: 'Interested property not found' });
        }
        const property = await Property.findOne({ _id: interestedProperty, user: req.user._id });
        if (!property) {
          return res.status(404).json({ error: 'Interested property not found' });
        }
        lead.interestedProperty = property._id;
      }
    }

    const updates = {
      name, email, phone, stage, intent, budget,
      preferredLocation, notes, source
    };
    for (const [field, value] of Object.entries(updates)) {
      if (value !== undefined) lead[field] = value;
    }
    await lead.save();
    res.json(lead);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};
router.put('/:id', protect, updateLead);
router.patch('/:id', protect, updateLead);

// UPDATE stage (Protected - ownership verified)
router.patch('/:id/stage', protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Lead not found' });
    }
    const { stage } = req.body;
    if (!isValidLeadStage(stage)) {
      return res.status(400).json({ error: `Invalid stage. Allowed stages: ${LEAD_STAGES.join(', ')}` });
    }
    const oldLead = await Lead.findOne({ _id: req.params.id, user: req.user._id });
    if (!oldLead) return res.status(404).json({ error: 'Lead not found or access denied' });
    const previousStage = oldLead.stage;
    oldLead.stage = stage;
    await oldLead.save();

    await ActivityLog.create({
      lead: oldLead._id,
      user: req.user._id,
      type: 'Stage Changed',
      title: 'Pipeline Stage Updated',
      note: `Deal moved from "${previousStage}" to "${stage}" for ${oldLead.name}`,
      author: req.user.name || 'Agent',
      isRead: false
    });
    res.json(oldLead);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ADD activity (Protected - ownership verified)
router.post('/:id/activity', protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Lead not found' });
    }
    const { type, note, author } = req.body;
    const lead = await Lead.findOne({ _id: req.params.id, user: req.user._id });
    if (!lead) return res.status(404).json({ error: 'Lead not found or access denied' });

    const activity = await ActivityLog.create({
      lead: lead._id,
      user: req.user._id,
      type: type || 'General',
      note,
      author: author || req.user.name || 'Agent'
    });
    res.status(201).json(activity);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
