const nodemailer = require('nodemailer');

/**
 * Dispatch an email notification through the agency's own Gmail account
 * (Gmail SMTP with a Google App Password). Google's sending limits and
 * account policies apply. Without GMAIL_USER / GMAIL_APP_PASSWORD the send
 * is simulated and only written to the server log.
 */
const sendEmail = async ({ to, subject, html, settings }) => {
  if (!to) return { success: false, reason: 'No recipient email specified' };

  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD; // Google 16-character App Password

  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: gmailUser,
          pass: gmailPass.replace(/\s+/g, '') // strip accidental spaces
        }
      });

      const agency = settings?.agencyName || 'ViewFlow Real Estate';
      const info = await transporter.sendMail({
        from: `"${agency}" <${gmailUser}>`,
        to,
        subject,
        html
      });

      return { success: true, provider: 'gmail_smtp', messageId: info.messageId };
    } catch (err) {
      console.error('[Gmail SMTP Error]:', err.message);
      return { success: false, provider: 'gmail_smtp', error: err.message };
    }
  }

  // Graceful simulation when credentials are not yet entered
  console.log(`📧 [EMAIL DISPATCH (SIMULATED)] To: "${to}" | Subject: "${subject}"`);
  return {
    success: true,
    simulated: true,
    message: `Email notification sent (Simulated). Add GMAIL_USER & GMAIL_APP_PASSWORD to .env for real delivery.`
  };
};

/**
 * Dispatch a WhatsApp alert using Meta's official WhatsApp Cloud API
 * (with optional CallMeBot fallback if WHATSAPP_API_KEY is configured).
 */
const sendWhatsApp = async ({ to, message, settings }) => {
  const targetPhone = to || process.env.WHATSAPP_PHONE || settings?.agentPhone;
  const cleanPhone = targetPhone ? targetPhone.replace(/[^0-9]/g, '') : '';

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (cleanPhone && accessToken && phoneNumberId) {
    try {
      const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';
      const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
      const templateName = process.env.WHATSAPP_TEMPLATE_NAME;

      const payload = templateName
        ? {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'template',
            template: {
              name: templateName,
              language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en_US' }
            }
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanPhone,
            type: 'text',
            text: { preview_url: false, body: message }
          };

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data?.messages?.[0]?.id) {
        return { success: true, provider: 'whatsapp_cloud', messageId: data.messages[0].id };
      }
      return {
        success: false,
        provider: 'whatsapp_cloud',
        error: data?.error?.message || 'WhatsApp Cloud API request failed'
      };
    } catch (err) {
      console.error('[WhatsApp Cloud API Error]:', err.message);
      return { success: false, provider: 'whatsapp_cloud', error: err.message };
    }
  }

  // Optional CallMeBot fallback
  const apiKey = process.env.WHATSAPP_API_KEY;
  if (cleanPhone && apiKey) {
    try {
      const encodedMsg = encodeURIComponent(message);
      const url = `https://api.callmebot.com/whatsapp.php?phone=${cleanPhone}&text=${encodedMsg}&apikey=${apiKey}`;

      const res = await fetch(url);
      const text = await res.text();

      if (res.ok && (text.includes('Message Queued') || text.includes('Success') || text.includes('Message Sent'))) {
        return { success: true, provider: 'whatsapp' };
      }
      return { success: false, provider: 'whatsapp', error: text || 'WhatsApp API request failed' };
    } catch (err) {
      console.error('[WhatsApp Error]:', err.message);
      return { success: false, provider: 'whatsapp', error: err.message };
    }
  }

  // Safe simulation mode
  console.log(`💬 [WHATSAPP ALERT (SIMULATED)] Phone: "${targetPhone || 'Default'}" | Text: "${message}"`);
  return {
    success: true,
    simulated: true,
    message: 'WhatsApp alert logged (Simulated). Add WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID in .env for live messages.'
  };
};

module.exports = { sendEmail, sendWhatsApp };
