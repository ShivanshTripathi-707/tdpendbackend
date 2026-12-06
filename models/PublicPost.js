const mongoose = require('mongoose');

const postSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  authorRole: { type: String, enum: ['police', 'citizen'], required: true },
  content: { type: String, required: true, trim: true, maxlength: 2000 },
  mediaUrl: { type: String },
  mediaType: { type: String, enum: ['image', 'video', 'none'], default: 'none' },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [longitude, latitude]
  },
  jurisdiction: { state: String, region: String, area: String },
  createdAt: { type: Date, default: Date.now },
});

postSchema.index({ location: '2dsphere' });
postSchema.index({ authorRole: 1, createdAt: -1 });

module.exports = mongoose.model('PublicPost', postSchema);
