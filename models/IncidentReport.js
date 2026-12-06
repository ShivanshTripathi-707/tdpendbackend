const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  category: {
    type: String,
    enum: ['Rash Driving', 'Road Rage', 'Accident', 'Traffic', 'Unsafe Feeling', 'Other'],
    required: true,
  },
  urgency: { type: String, enum: ['high', 'medium', 'low'], default: 'low' },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  mediaUrl: { type: String },
  mediaType: { type: String, enum: ['image', 'video', 'none'], default: 'none' },
  locationType: { type: String, enum: ['current', 'live'], required: true },
  isLiveActive: { type: Boolean, default: false },
  liveExpiresAt: { type: Date },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [longitude, latitude]
  },
  address: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'seen', 'resolved'], default: 'pending' },
  seenBy: {
    officerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    officerName: String,
    post: String,
    station: String,
    seenAt: Date,
  },
  resolvedAt: Date,
  createdAt: { type: Date, default: Date.now },
});

incidentSchema.index({ location: '2dsphere' });
incidentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('IncidentReport', incidentSchema);
