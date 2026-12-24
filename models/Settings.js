const mongoose = require('mongoose');

const SettingsSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true
    },
    agencyName: {
      type: String,
      default: 'ViewFlow Premier Real Estate'
    },
    agentEmail: {
      type: String,
      default: 'admin@viewflow.demo'
    },
    agentPhone: {
      type: String,
      default: '+15550192834'
    },
    emailSignature: {
      type: String,
      default: 'Best regards,\nYour ViewFlow Property Concierge Team'
    },
    // Notification toggles
    enableEmailConfirmation: {
      type: Boolean,
      default: true
    },
    enableEmailReminder: {
      type: Boolean,
      default: true
    },
    enableWhatsAppReminder: {
      type: Boolean,
      default: true
    },
    // Hours before a viewing to dispatch its reminder. The scheduler
    // clamps legacy/out-of-range values into this same window.
    reminderHoursBefore: {
      type: Number,
      default: 2,
      min: 0.25,
      max: 168
    },
    autoPromoteLeadOnBooking: {
      type: Boolean,
      default: true
    },
    // Custom Reminder Templates with Placeholders
    emailReminderSubject: {
      type: String,
      default: 'Reminder: Upcoming Viewing for {propertyTitle} on {viewingDate} at {viewingTime}'
    },
    emailReminderBody: {
      type: String,
      default: ''
    },
    whatsappReminderBody: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Settings', SettingsSchema);
