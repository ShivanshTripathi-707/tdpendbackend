const mongoose = require('mongoose');
const PublicPost = require('../models/PublicPost');
const { saveMedia } = require('../utils/media');
const { parseCoords, withinRadius, clampRadius } = require('../utils/geo');

const bad = (res, message, status = 400) => res.status(status).json({ message });

// POST /api/posts  (verified police & citizens)
exports.createPost = async (req, res, next) => {
  try {
    const { content, lat, lng, state, region, area } = req.body;
    if (!content || !content.trim()) return bad(res, 'Write something to post');
    const coords = parseCoords(lat, lng);
    if (!coords) return bad(res, 'Location is required so nearby people can see your post');

    const media = await saveMedia(req.file, req);
    const pd = req.user.policeDetails || {};
    const jurisdiction =
      req.user.role === 'police'
        ? { state: state || pd.state, region: region || pd.region, area: area || pd.area }
        : undefined;

    const post = await PublicPost.create({
      author: req.user._id,
      authorRole: req.user.role,
      content: content.trim(),
      mediaUrl: media.mediaUrl,
      mediaType: media.mediaType,
      location: { type: 'Point', coordinates: coords },
      jurisdiction,
    });
    await post.populate('author', 'name role profilePhoto policeDetails.post policeDetails.area');
    res.status(201).json(post);
  } catch (err) {
    next(err);
  }
};

// GET /api/posts/feed?type=police|community&lat=..&lng=..&radius=..
exports.getFeed = async (req, res, next) => {
  try {
    const type = req.query.type === 'community' ? 'community' : 'police';
    const coords = parseCoords(req.query.lat, req.query.lng);
    if (!coords) return bad(res, 'Location is required to load your area feed');
    const radius = clampRadius(req.query.radius, 10, 100);

    const posts = await PublicPost.find({
      authorRole: type === 'police' ? 'police' : 'citizen',
      location: withinRadius(coords, radius),
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('author', 'name role profilePhoto policeDetails.post policeDetails.area');
    res.json(posts);
  } catch (err) {
    next(err);
  }
};

// DELETE /api/posts/:id  (police only)
exports.deletePost = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Post not found', 404);
    const post = await PublicPost.findByIdAndDelete(req.params.id);
    if (!post) return bad(res, 'Post not found', 404);
    res.json({ message: 'Post deleted', id: post._id });
  } catch (err) {
    next(err);
  }
};
