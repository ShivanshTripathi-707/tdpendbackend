const router = require('express').Router();
const c = require('../controllers/postController');
const { protect, isVerified } = require('../middleware/authMiddleware');
const { isPolice } = require('../middleware/roleMiddleware');
const upload = require('../middleware/uploadMiddleware');

router.use(protect);

router.post('/', isVerified, upload.single('media'), c.createPost);
router.get('/feed', c.getFeed);
router.delete('/:id', isPolice, c.deletePost);

module.exports = router;
