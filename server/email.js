// Transactional delivery for guest verification links. Nothing is marked as
// sent unless the configured provider accepts the message; local dev mode
// exposes a code instead. Supports Resend and Brevo through the same API.
const cfg = require('./config');

async function deliver(to, subject, text) {
  if (cfg.email.provider === 'resend') {
    const from = cfg.email.fromName
      ? `${cfg.email.fromName} <${cfg.email.from}>`
      : cfg.email.from;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${cfg.email.apiKey}`,
        'content-type': 'application/json',
        'user-agent': 'FindU/1.0'
      },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!res.ok) throw new Error(`Resend rejected the message: ${res.status}`);
    return;
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': cfg.email.apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: cfg.email.fromName, email: cfg.email.from },
      to: [{ email: to }],
      subject,
      textContent: text
    })
  });
  if (!res.ok) throw new Error(`Brevo rejected the message: ${res.status}`);
}

async function sendVerification(to, link, code) {
  if (!cfg.email.configured) {
    return { sent: false, delivery: cfg.email.devMode ? 'dev' : 'not_configured' };
  }

  const text = [
    'FindU verification',
    '',
    'Confirm that this address belongs to you:',
    link,
    '',
    `Or enter this code: ${code}`,
    '',
    'If you did not request this, you can ignore this message.'
  ].join('\n');

  try {
    await deliver(to, 'Confirm your FindU report', text);
    return { sent: true, delivery: 'email' };
  } catch (err) {
    console.error('Email provider rejected verification message:', err.message);
    return { sent: false, delivery: 'provider_error' };
  }
}

async function sendVerificationCode(to, code) {
  if (!cfg.email.configured) {
    return { sent: false, delivery: cfg.email.devMode ? 'dev' : 'not_configured' };
  }

  const text = [
    'FindU verification code',
    '',
    `Your new code is: ${code}`,
    '',
    'Enter it on your private FindU page. If you did not request this, you can ignore this message.'
  ].join('\n');

  try {
    await deliver(to, 'Your FindU code', text);
    return { sent: true, delivery: 'email' };
  } catch (err) {
    console.error('Email provider rejected verification code:', err.message);
    return { sent: false, delivery: 'provider_error' };
  }
}

module.exports = { sendVerification, sendVerificationCode };
