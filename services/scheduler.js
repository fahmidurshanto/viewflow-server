const cron = require('node-cron');
const Viewing = require('../models/Viewing');
const Settings = require('../models/Settings');
const { sendEmail, sendWhatsApp } = require('./notificationService');
const { hasPlanFeature } = require('../config/plans');
const {
  renderTemplate,
  DEFAULT_EMAIL_SUBJECT,
  DEFAULT_EMAIL_BODY,
  DEFAULT_WHATSAPP_BODY
} = require('../utils/templateEngine');

// Reminder lead time is per agency (Settings.reminderHoursBefore), not a
// fixed window. Values are clamped into this range so a legacy or
// hand-edited setting cannot schedule reminders absurdly early/late.
const MIN_REMINDER_HOURS_BEFORE = 0.25;
const MAX_REMINDER_HOURS_BEFORE = 168; // one week
const DEFAULT_REMINDER_HOURS_BEFORE = 2;

const normalizeReminderHoursBefore = (value) => {
  const hours = Number(value);
  if (!Number.isFinite(hours)) return DEFAULT_REMINDER_HOURS_BEFORE;
  return Math.min(
    MAX_REMINDER_HOURS_BEFORE,
    Math.max(MIN_REMINDER_HOURS_BEFORE, hours)
  );
};

// A viewing is due once `now` reaches (viewingTime - leadTime) and stays
// due until the viewing starts, so a scheduler that was down catches up
// instead of silently dropping the reminder. Past viewings, cancelled /
// completed viewings and viewings already reminded are never due again
// (reminderSent is the single dedupe flag).
const isReminderDue = (viewing, settings, now = new Date()) => {
  if (!viewing || viewing.reminderSent) return false;
  if (viewing.status && viewing.status !== 'Scheduled') return false;
  const viewingTime = new Date(viewing.scheduledDate).getTime();
  const nowMs = new Date(now).getTime();
  if (!Number.isFinite(viewingTime) || viewingTime <= nowMs) return false;
  const leadMs =
    normalizeReminderHoursBefore(settings?.reminderHoursBefore) * 60 * 60 * 1000;
  return nowMs >= viewingTime - leadMs;
};

const ownerIdOf = (viewing) => {
  const owner = viewing?.user;
  if (!owner) return null;
  return String(owner._id || owner);
};

// Which channels would actually be attempted for this viewing. WhatsApp is
// plan-gated server-side (Growth/Enterprise with an active subscription or
// unexpired trial) in addition to the agency's own toggle; email only
// follows the agency toggle. A missing contact address disables that
// channel for this lead.
const reminderChannelsFor = (viewing, settings, now = new Date()) => ({
  email: Boolean(
    settings?.enableEmailReminder !== false && viewing?.lead?.email
  ),
  whatsapp: Boolean(
    settings?.enableWhatsAppReminder !== false &&
      viewing?.lead?.phone &&
      hasPlanFeature(viewing?.user, 'allowWhatsApp', now)
  )
});

// Pure selection step (unit-tested): given candidate viewings and a way to
// resolve each owner's settings (Map, plain object keyed by owner id, or a
// function of the viewing), return the due ones with their channels.
const selectDueViewings = (viewings, settingsByOwnerId, now = new Date()) => {
  const resolveSettings = (viewing) => {
    if (typeof settingsByOwnerId === 'function') return settingsByOwnerId(viewing);
    if (!settingsByOwnerId) return null;
    const ownerId = ownerIdOf(viewing);
    if (settingsByOwnerId instanceof Map) return settingsByOwnerId.get(ownerId) || null;
    return settingsByOwnerId[ownerId] || null;
  };

  return (viewings || [])
    .filter((viewing) => viewing?.lead)
    .map((viewing) => {
      const settings = resolveSettings(viewing);
      return {
        viewing,
        settings,
        reminderHoursBefore: normalizeReminderHoursBefore(
          settings?.reminderHoursBefore
        ),
        channels: reminderChannelsFor(viewing, settings, now)
      };
    })
    .filter(({ viewing, settings }) => isReminderDue(viewing, settings, now));
};

const buildTemplateVars = (viewing, settings) => {
  const propertyTitle = viewing.property?.title || 'Property Viewing';
  const scheduled = new Date(viewing.scheduledDate);
  const locationStr = viewing.property?.address
    ? `${viewing.property.address.street || ''}${viewing.property.address.city ? ', ' + viewing.property.address.city : ''}`.trim() || 'Property Location'
    : 'Property Location';
  return {
    propertyTitle,
    locationStr,
    formattedDate: scheduled.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }),
    formattedTime: scheduled.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    }),
    durationStr: `${viewing.durationMinutes || 45} mins`,
    templateVars: {
      clientName: viewing.lead.name || 'Valued Client',
      propertyTitle,
      viewingDate: scheduled.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }),
      viewingTime: scheduled.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      }),
      duration: `${viewing.durationMinutes || 45} mins`,
      location: locationStr,
      agencyName: settings?.agencyName || 'ViewFlow Premier Real Estate',
      agentEmail: settings?.agentEmail || '',
      agentPhone: settings?.agentPhone || '',
      emailSignature:
        settings?.emailSignature ||
        `Best regards,\n${settings?.agencyName || 'ViewFlow Concierge Team'}`
    }
  };
};

// One scheduler pass. Dependencies are injectable so tests can run the real
// selection/dedupe logic against in-memory stubs (no MongoDB, no cron).
const processDueReminders = async ({
  now = new Date(),
  ViewingModel = Viewing,
  SettingsModel = Settings,
  sendEmailFn = sendEmail,
  sendWhatsAppFn = sendWhatsApp
} = {}) => {
  const summary = { candidates: 0, due: 0, sent: 0, skippedNoChannel: 0, failed: 0 };

  // Widest possible lead time bounds the query; the exact per-agency
  // window is applied by selectDueViewings below.
  const horizon = new Date(
    now.getTime() + MAX_REMINDER_HOURS_BEFORE * 60 * 60 * 1000
  );
  const candidates = await ViewingModel.find({
    status: 'Scheduled',
    reminderSent: false,
    scheduledDate: { $gt: now, $lte: horizon }
  })
    .populate('lead property')
    .populate({
      path: 'user',
      select: 'subscriptionPlan subscriptionStatus trialEndsAt'
    });
  summary.candidates = candidates.length;

  // One settings lookup per owner, not per viewing. Ownerless legacy
  // viewings get no settings (defaults) rather than some other tenant's.
  const settingsByOwnerId = new Map();
  for (const viewing of candidates) {
    const ownerId = ownerIdOf(viewing);
    if (ownerId && !settingsByOwnerId.has(ownerId)) {
      settingsByOwnerId.set(
        ownerId,
        await SettingsModel.findOne({ user: ownerId })
      );
    }
  }

  const due = selectDueViewings(candidates, settingsByOwnerId, now);
  summary.due = due.length;

  for (const { viewing, settings, channels } of due) {
    if (!channels.email && !channels.whatsapp) {
      // Nothing would be sent (toggles off / WhatsApp not on this plan /
      // no contact details). Leave reminderSent false so enabling a
      // channel before the viewing still delivers the reminder.
      summary.skippedNoChannel += 1;
      continue;
    }

    const { propertyTitle, locationStr, formattedDate, formattedTime, durationStr, templateVars } =
      buildTemplateVars(viewing, settings);
    const results = [];

    if (channels.whatsapp) {
      const rawWaTemplate =
        settings?.whatsappReminderBody?.trim() || DEFAULT_WHATSAPP_BODY;
      try {
        results.push(
          await sendWhatsAppFn({
            to: viewing.lead.phone,
            message: renderTemplate(rawWaTemplate, templateVars),
            settings
          })
        );
      } catch (err) {
        console.error('[Reminder WhatsApp Error]:', err.message);
        results.push({ success: false, error: err.message });
      }
    }

    if (channels.email) {
      const rawSubjectTemplate =
        settings?.emailReminderSubject?.trim() || DEFAULT_EMAIL_SUBJECT;
      const rawBodyTemplate =
        settings?.emailReminderBody?.trim() || DEFAULT_EMAIL_BODY;
      const renderedBody = renderTemplate(rawBodyTemplate, templateVars);
      const formattedHtmlBody = renderedBody
        .split('\n\n')
        .map(
          (para) =>
            `<p style="margin: 0 0 14px 0; line-height: 1.6; color: #334155;">${para.replace(/\n/g, '<br/>')}</p>`
        )
        .join('');

      try {
        results.push(
          await sendEmailFn({
            to: viewing.lead.email,
            subject: renderTemplate(rawSubjectTemplate, templateVars),
            html: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
                <div style="margin-bottom: 20px;">
                  <span style="display: inline-block; padding: 4px 10px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; border-radius: 20px; background-color: #eff6ff; color: #2563eb;">Viewing Reminder</span>
                </div>
                <div style="font-size: 15px; color: #334155;">
                  ${formattedHtmlBody}
                </div>
                <div style="background-color: #f8fafc; padding: 18px; border-radius: 12px; margin: 20px 0; border-left: 4px solid #2563eb;">
                  <p style="margin: 4px 0; color: #0f172a;"><strong>Property:</strong> ${propertyTitle}</p>
                  <p style="margin: 4px 0; color: #0f172a;"><strong>Date & Time:</strong> ${formattedDate} at ${formattedTime} (${durationStr})</p>
                  <p style="margin: 4px 0; color: #0f172a;"><strong>Location:</strong> ${locationStr}</p>
                </div>
                <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
                <p style="color: #94a3b8; font-size: 12px; margin-bottom: 0;">
                  Sent via ${settings?.agencyName || 'ViewFlow'} • Direct Concierge Service
                </p>
              </div>
            `,
            settings
          })
        );
      } catch (err) {
        console.error('[Reminder Email Error]:', err.message);
        results.push({ success: false, error: err.message });
      }
    }

    // Mark sent only when at least one attempted channel succeeded (a
    // simulated send without provider credentials counts as processed,
    // matching notificationService). If every channel failed, leave the
    // flag false so the next 5-minute pass retries before the viewing.
    if (results.some((result) => result && result.success !== false)) {
      viewing.reminderSent = true;
      await viewing.save();
      summary.sent += 1;
      console.log(`[Reminder Processed] ${viewing.lead.name} for ${propertyTitle}`);
    } else {
      summary.failed += 1;
    }
  }

  return summary;
};

/**
 * In-process reminder scheduler: node-cron checks every 5 minutes for
 * viewings whose agency-configured lead time (Settings.reminderHoursBefore,
 * default 2 hours) has been reached, and dispatches email / WhatsApp
 * reminders. It only runs while this server process stays alive — on
 * Passenger/shared hosting that idles or recycles the app, reminders are
 * delayed until the next request wakes it (and missed once the viewing
 * time passes). Run a single always-on instance for reliable reminders.
 */
const initReminderScheduler = () => {
  return cron.schedule('*/5 * * * *', async () => {
    try {
      await processDueReminders();
    } catch (err) {
      console.error('Error running scheduler:', err.message);
    }
  });
};

module.exports = initReminderScheduler;
module.exports.initReminderScheduler = initReminderScheduler;
module.exports.processDueReminders = processDueReminders;
module.exports.selectDueViewings = selectDueViewings;
module.exports.isReminderDue = isReminderDue;
module.exports.normalizeReminderHoursBefore = normalizeReminderHoursBefore;
module.exports.reminderChannelsFor = reminderChannelsFor;
module.exports.MIN_REMINDER_HOURS_BEFORE = MIN_REMINDER_HOURS_BEFORE;
module.exports.MAX_REMINDER_HOURS_BEFORE = MAX_REMINDER_HOURS_BEFORE;
module.exports.DEFAULT_REMINDER_HOURS_BEFORE = DEFAULT_REMINDER_HOURS_BEFORE;
