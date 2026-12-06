const nodemailer = require('nodemailer');

let transporter;
function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

/** Returns true if an email was sent (or the OTP was logged in dev mode). */
async function sendOtpEmail(to, name, code) {
  const t = getTransporter();
  if (!t) {
    console.log(`\n[DEV] SMTP is not configured. Verification code for ${to}: ${code}\n`);
    return true;
  }
  try {
    await t.sendMail({
      from: `"Traffic Safety Portal" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
      to,
      subject: 'Your verification code',
      text: `Hi ${name}, your verification code is ${code}. It expires in 10 minutes.`,
      html: `<p>Hi ${name},</p><p>Your verification code is</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in 10 minutes.</p>`,
    });
    return true;
  } catch (err) {
    console.error('Failed to send OTP email:', err.message);
    return false;
  }
}

module.exports = { sendOtpEmail };
