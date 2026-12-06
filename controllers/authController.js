const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendOtpEmail } = require('../config/mailer');
const { saveMedia } = require('../utils/media');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hashAadhaar = (n) => sha256(`${process.env.AADHAR_SALT || ''}${n}`);
const hashOtp = (code) => sha256(`${code}${process.env.JWT_SECRET}`);
const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

async function issueOtp(user) {
  const code = String(crypto.randomInt(100000, 1000000));
  user.otp = { code: hashOtp(code), expiresAt: new Date(Date.now() + OTP_TTL_MS), attempts: 0 };
  await user.save();
  return sendOtpEmail(user.email, user.name, code);
}

const bad = (res, message, status = 400) => res.status(status).json({ message });

exports.registerCitizen = async (req, res, next) => {
  try {
    const { name, email, phone, aadhaar, password } = req.body;
    if (!name || !email || !phone || !aadhaar || !password) return bad(res, 'All fields except photo are required');
    if (!EMAIL_RE.test(email)) return bad(res, 'Enter a valid email address');
    if (!/^\d{10}$/.test(phone)) return bad(res, 'Phone number must be 10 digits');
    if (!/^\d{12}$/.test(aadhaar)) return bad(res, 'Aadhaar number must be exactly 12 digits');
    if (password.length < 8) return bad(res, 'Password must be at least 8 characters');

    const aadharHash = hashAadhaar(aadhaar);
    const mail = email.toLowerCase().trim();

    // Clear out abandoned, never-verified sign-ups that would block a retry
    await User.deleteMany({
      isVerified: false,
      $or: [{ email: mail }, { phone }, { aadharHash }],
    });

    if (await User.findOne({ email: mail })) return bad(res, 'An account with this email already exists', 409);
    if (await User.findOne({ phone })) return bad(res, 'An account with this phone number already exists', 409);
    if (await User.findOne({ aadharHash })) return bad(res, 'An account with this Aadhaar number already exists', 409);

    let profilePhoto = '';
    if (req.file && req.file.mimetype.startsWith('image/')) {
      profilePhoto = (await saveMedia(req.file, req)).mediaUrl || '';
    }

    const user = await User.create({
      role: 'citizen', name, email: mail, phone, aadharHash, password, profilePhoto,
    });
    const emailSent = await issueOtp(user);
    res.status(201).json({ message: 'Account created. Enter the code sent to your email.', email: user.email, emailSent });
  } catch (err) {
    next(err);
  }
};

exports.registerPolice = async (req, res, next) => {
  try {
    const { name, email, post, state, region, area, rto, age, password, departmentCode } = req.body;
    if (!name || !email || !post || !state || !region || !area || !age || !password) {
      return bad(res, 'Please fill in all required fields');
    }
    if (!EMAIL_RE.test(email)) return bad(res, 'Enter a valid email address');
    if (password.length < 8) return bad(res, 'Password must be at least 8 characters');
    const ageNum = Number(age);
    if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 70) return bad(res, 'Enter a valid age (18–70)');

    // Optional protection against random sign-ups as police
    const requiredCode = process.env.POLICE_REGISTRATION_CODE;
    if (requiredCode && departmentCode !== requiredCode) return bad(res, 'Invalid department verification code', 403);

    const mail = email.toLowerCase().trim();
    await User.deleteMany({ isVerified: false, email: mail });
    if (await User.findOne({ email: mail })) return bad(res, 'An account with this email already exists', 409);

    const user = await User.create({
      role: 'police', name, email: mail, password,
      policeDetails: { post, state, region, area, rto: rto || '', age: ageNum },
    });
    const emailSent = await issueOtp(user);
    res.status(201).json({ message: 'Account created. Enter the code sent to your email.', email: user.email, emailSent });
  } catch (err) {
    next(err);
  }
};

exports.verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return bad(res, 'Email and code are required');

    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select(
      '+otp.code +otp.expiresAt +otp.attempts'
    );
    if (!user) return bad(res, 'Account not found', 404);
    if (user.isVerified) return bad(res, 'Email is already verified');
    if (!user.otp || !user.otp.code) return bad(res, 'No active code. Request a new one.');
    if ((user.otp.attempts || 0) >= MAX_OTP_ATTEMPTS) return bad(res, 'Too many attempts. Request a new code.', 429);
    if (user.otp.expiresAt < new Date()) return bad(res, 'Code expired. Request a new one.');

    if (hashOtp(String(otp).trim()) !== user.otp.code) {
      user.otp.attempts = (user.otp.attempts || 0) + 1;
      await user.save();
      return bad(res, 'Incorrect code');
    }

    user.isVerified = true;
    user.otp = { code: undefined, expiresAt: undefined, attempts: 0 };
    await user.save();
    res.json({ token: signToken(user), user });
  } catch (err) {
    next(err);
  }
};

exports.resendOtp = async (req, res, next) => {
  try {
    const user = await User.findOne({ email: String(req.body.email || '').toLowerCase().trim() });
    // Same response whether or not the account exists
    if (user && !user.isVerified) await issueOtp(user);
    res.json({ message: 'If the account needs verification, a new code has been sent.' });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return bad(res, 'Email and password are required');
    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
    if (!user || !(await user.comparePassword(password))) return bad(res, 'Incorrect email or password', 401);
    if (!user.isVerified) {
      return res.status(403).json({ message: 'Verify your email to continue', needsVerification: true, email: user.email });
    }
    res.json({ token: signToken(user), user });
  } catch (err) {
    next(err);
  }
};

exports.me = (req, res) => res.json({ user: req.user });
