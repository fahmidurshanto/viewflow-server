const express = require('express');
const router = express.Router();
const Settings = require('../models/Settings');
const { protect } = require('../middleware/auth');
const { requireFeature } = require('../middleware/planAccess');
const { requireRole } = require('../middleware/roles');
const { isDemoResetEnabled, resetDemoDataForUser } = require('../services/demoData');
const { sendEmail, sendWhatsApp } = require('../services/notificationService');

// GET settings (Protected - tenant isolated)
router.get('/', protect, async (req, res) => {
  try {
    const userQuery = { user: req.user._id };
    let settings = await Settings.findOne(userQuery);
    if (!settings) {
      settings = await Settings.create({
        user: req.user._id,
        agentEmail: req.user.email,
        agencyName: req.user.agencyName || 'ViewFlow Premier Real Estate'
      });
    }
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fields a tenant may change on their own settings. Everything else in the
// body (user, _id, timestamps, ...) is ignored so ownership cannot move.
const SETTINGS_FIELDS = [
  'agencyName', 'agentEmail', 'agentPhone', 'emailSignature',
  'enableEmailConfirmation', 'enableEmailReminder', 'enableWhatsAppReminder',
  'reminderHoursBefore', 'autoPromoteLeadOnBooking',
  'emailReminderSubject', 'emailReminderBody', 'whatsappReminderBody'
];

// UPDATE settings (Protected - tenant isolated)
router.put('/', protect, async (req, res) => {
  try {
    const updates = {};
    for (const field of SETTINGS_FIELDS) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    if (updates.reminderHoursBefore !== undefined) {
      const hours = Number(updates.reminderHoursBefore);
      if (!Number.isFinite(hours) || hours < 0.25 || hours > 168) {
        return res.status(400).json({
          error: 'reminderHoursBefore must be a number between 0.25 and 168 (hours before the viewing).'
        });
      }
      updates.reminderHoursBefore = hours;
    }

    const userQuery = { user: req.user._id };
    let settings = await Settings.findOne(userQuery);
    if (!settings) {
      settings = new Settings({ ...updates, user: req.user._id });
    } else {
      Object.assign(settings, updates);
    }
    await settings.save();
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// TEST EMAIL (Gmail SMTP via the agency's own account - Protected)
router.post('/test-email', protect, async (req, res) => {
  try {
    const { toEmail } = req.body;
    const userQuery = { user: req.user._id };
    const settings = await Settings.findOne(userQuery);

    const recipient = toEmail || req.user.email || settings?.agentEmail;
    const { renderTemplate, DEFAULT_EMAIL_SUBJECT, DEFAULT_EMAIL_BODY } = require('../utils/templateEngine');

    const sampleVars = {
      clientName: req.user.name || 'Sarah Jenkins (Test Client)',
      propertyTitle: 'Modern Waterfront Luxury Villa',
      viewingDate: new Date(Date.now() + 86400000).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      viewingTime: '02:00 PM',
      duration: '45 mins',
      location: '124 Marina Boulevard, Miami, FL',
      agencyName: settings?.agencyName || 'ViewFlow Premier Real Estate',
      agentEmail: settings?.agentEmail || req.user.email || 'agent@viewflow.demo',
      agentPhone: settings?.agentPhone || '+1 (555) 019-2834',
      emailSignature: settings?.emailSignature || `Best regards,\n${settings?.agencyName || 'ViewFlow Concierge Team'}`
    };

    const rawSubject = settings?.emailReminderSubject?.trim() || DEFAULT_EMAIL_SUBJECT;
    const rawBody = settings?.emailReminderBody?.trim() || DEFAULT_EMAIL_BODY;

    const renderedSubject = `[Test] ${renderTemplate(rawSubject, sampleVars)}`;
    const renderedBody = renderTemplate(rawBody, sampleVars);
    const formattedHtmlBody = renderedBody
      .split('\n\n')
      .map(para => `<p style="margin: 0 0 14px 0; line-height: 1.6; color: #334155;">${para.replace(/\n/g, '<br/>')}</p>`)
      .join('');

    const result = await sendEmail({
      to: recipient,
      subject: renderedSubject,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
          <div style="margin-bottom: 20px;">
            <span style="display: inline-block; padding: 4px 10px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; border-radius: 20px; background-color: #f0fdf4; color: #16a34a; border: 1px solid #bbf7d0;">Test Email Delivery</span>
          </div>
          <div style="font-size: 15px; color: #334155;">
            ${formattedHtmlBody}
          </div>
          <div style="background-color: #f8fafc; padding: 18px; border-radius: 12px; border-left: 4px solid #2563eb; margin: 20px 0;">
            <p style="margin: 4px 0; color: #0f172a;"><strong>Property:</strong> ${sampleVars.propertyTitle}</p>
            <p style="margin: 4px 0; color: #0f172a;"><strong>Date & Time:</strong> ${sampleVars.viewingDate} at ${sampleVars.viewingTime} (${sampleVars.duration})</p>
            <p style="margin: 4px 0; color: #0f172a;"><strong>Location:</strong> ${sampleVars.location}</p>
          </div>
          <p style="color: #64748b; font-size: 12px; margin-top: 16px;">
            This is a test notification demonstrating your customized email template.
          </p>
        </div>
      `,
      settings
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// TEST WHATSAPP (Protected - Gated for Growth/Enterprise)
router.post('/test-whatsapp', protect, requireFeature('allowWhatsApp', 'Growth'), async (req, res) => {
  try {
    const { toPhone } = req.body;
    const userQuery = { user: req.user._id };
    const settings = await Settings.findOne(userQuery);

    const recipient = toPhone || settings?.agentPhone;
    const { renderTemplate, DEFAULT_WHATSAPP_BODY } = require('../utils/templateEngine');

    const sampleVars = {
      clientName: req.user.name || 'Sarah Jenkins',
      propertyTitle: 'Modern Waterfront Luxury Villa',
      viewingDate: new Date(Date.now() + 86400000).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      viewingTime: '02:00 PM',
      duration: '45 mins',
      location: '124 Marina Boulevard, Miami, FL',
      agencyName: settings?.agencyName || 'ViewFlow Premier Real Estate',
      agentEmail: settings?.agentEmail || req.user.email || 'agent@viewflow.demo',
      agentPhone: settings?.agentPhone || '+1 (555) 019-2834',
      emailSignature: settings?.emailSignature || `Best regards,\n${settings?.agencyName || 'ViewFlow Concierge Team'}`
    };

    const rawWaTemplate = settings?.whatsappReminderBody?.trim() || DEFAULT_WHATSAPP_BODY;
    const renderedMsg = renderTemplate(rawWaTemplate, sampleVars);

    const result = await sendWhatsApp({
      to: recipient,
      message: `🔔 [Test Alert] ${renderedMsg}`,
      settings
    });
    res.json(result);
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
    return res.json({ success: true, message: 'Demo data successfully refreshed!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
