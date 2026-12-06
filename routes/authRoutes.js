const router = require('express').Router();
const c = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

router.post('/register/citizen', upload.single('profilePhoto'), c.registerCitizen);
router.post('/register/police', c.registerPolice);
router.post('/verify-otp', c.verifyOtp);
router.post('/resend-otp', c.resendOtp);
router.post('/login', c.login);
router.get('/me', protect, c.me);

module.exports = router;
