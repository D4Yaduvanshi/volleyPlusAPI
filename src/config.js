function requiredSecret(name) {
  const value = process.env[name];
  if (!value || Buffer.byteLength(value) < 32) {
    throw new Error(`${name} must be configured with at least 32 bytes`);
  }
  return value;
}

function loadConfig() {
  return {
    port: Number(process.env.PORT || 3000),
    database: {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT || 5432),
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000
    },
    auth: {
      accessSecret: requiredSecret('AUTH_ACCESS_SECRET'),
      refreshSecret: requiredSecret('AUTH_REFRESH_SECRET'),
      otpSecret: requiredSecret('OTP_HASH_SECRET'),
      googleClientIds: (process.env.GOOGLE_CLIENT_IDS || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
      metaPhoneNumberId: process.env.META_WHATSAPP_PHONE_NUMBER_ID,
      metaAccessToken: process.env.META_WHATSAPP_ACCESS_TOKEN,
      metaGraphApiVersion: process.env.META_GRAPH_API_VERSION || 'v22.0',
      metaOtpTemplateName: process.env.META_WHATSAPP_OTP_TEMPLATE_NAME,
      metaOtpTemplateLanguage: process.env.META_WHATSAPP_OTP_TEMPLATE_LANGUAGE || 'en_US'
    }
  };
}

module.exports = { loadConfig };
