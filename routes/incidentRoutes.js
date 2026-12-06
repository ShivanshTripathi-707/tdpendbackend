const router = require('express').Router();
const c = require('../controllers/incidentController');
const { protect, isVerified } = require('../middleware/authMiddleware');
const { isPolice, isCitizen } = require('../middleware/roleMiddleware');
const upload = require('../middleware/uploadMiddleware');

router.use(protect, isVerified);

// Citizen
router.post('/', isCitizen, upload.single('media'), c.createIncident);
router.get('/my-reports', isCitizen, c.getMyReports);
router.patch('/:id/live-stop', isCitizen, c.stopLive);

// Police only: private reports are never exposed to citizens' feeds
router.get('/police', isPolice, c.getPoliceIncidents);
router.patch('/:id/seen', isPolice, c.markSeen);
router.patch('/:id/resolve', isPolice, c.markResolved);

module.exports = router;
