const { HttpError } = require('../errors');

function createWhatsAppService(config) {
  function isConfigured() {
    return Boolean(
      config.metaPhoneNumberId
      && config.metaAccessToken
      && config.metaOtpTemplateName
      && /^v\d+\.\d+$/.test(config.metaGraphApiVersion)
    );
  }

  async function sendOtp(phone, code) {
    const response = await fetch(
      `https://graph.facebook.com/${config.metaGraphApiVersion}/${encodeURIComponent(config.metaPhoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.metaAccessToken}`,
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone,
          type: 'template',
          template: {
            name: config.metaOtpTemplateName,
            language: { code: config.metaOtpTemplateLanguage },
            components: [{
              type: 'body',
              parameters: [{ type: 'text', text: code }]
            }]
          }
        })
      }
    );
    if (!response.ok) throw new HttpError(502, 'WhatsApp message could not be sent');
  }

  return { isConfigured, sendOtp };
}

module.exports = { createWhatsAppService };
