// Optional Brevo delivery for guest verification links. Nothing is marked as sent
// unless the provider accepts the message; local dev mode exposes a code instead.
const cfg = require('./config');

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
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cfg.email.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: cfg.email.fromName, email: cfg.email.from },
        to: [{ email: to }],
        subject: 'Confirm your FindU report',
        textContent: text
      })
    });
    if (!res.ok) {
      console.error('Email provider rejected verification message:', res.status);
      return { sent: false, delivery: 'provider_error' };
    }
    return { sent: true, delivery: 'email' };
  } catch (err) {
    console.error('Email provider unavailable:', err.message);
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
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cfg.email.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: cfg.email.fromName, email: cfg.email.from },
        to: [{ email: to }],
        subject: 'Your FindU code',
        textContent: text
      })
    });
    if (!res.ok) {
      console.error('Email provider rejected verification code:', res.status);
      return { sent: false, delivery: 'provider_error' };
    }
    return { sent: true, delivery: 'email' };
  } catch (err) {
    console.error('Email provider unavailable:', err.message);
    return { sent: false, delivery: 'provider_error' };
  }
}

module.exports = { sendVerification, sendVerificationCode };
