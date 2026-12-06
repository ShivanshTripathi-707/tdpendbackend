const mongoose = require('mongoose');
const IncidentReport = require('../models/IncidentReport');
const { saveMedia } = require('../utils/media');
const { parseCoords, withinRadius, clampRadius } = require('../utils/geo');
const { emitToPolice, emitToUser } = require('../socket/socketHandler');

const CATEGORIES = ['Rash Driving', 'Road Rage', 'Accident', 'Traffic', 'Unsafe Feeling', 'Other'];
const URGENCY = {
  Accident: 'high', 'Unsafe Feeling': 'high', 'Road Rage': 'high',
  'Rash Driving': 'medium', Traffic: 'low', Other: 'low',
};
const bad = (res, message, status = 400) => res.status(status).json({ message });
const withReporter = (id) => IncidentReport.findById(id).populate('reporter', 'name phone');

// POST /api/incidents  (verified citizens)
exports.createIncident = async (req, res, next) => {
  try {
    const { category, description, locationType, lat, lng, address, durationMinutes } = req.body;
    if (!CATEGORIES.includes(category)) return bad(res, 'Choose a valid category');
    if (!description || !description.trim()) return bad(res, 'Add a short description');
    if (!['current', 'live'].includes(locationType)) return bad(res, 'Choose a location mode');
    const coords = parseCoords(lat, lng);
    if (!coords) return bad(res, 'Location is required to send a report');

    const media = await saveMedia(req.file, req);
    const live = locationType === 'live';
    const minutes = Math.min(Math.max(Number(durationMinutes) || 30, 5), 60);

    const incident = await IncidentReport.create({
      reporter: req.user._id,
      category,
      urgency: URGENCY[category],
      description: description.trim(),
      mediaUrl: media.mediaUrl,
      mediaType: media.mediaType,
      locationType,
      isLiveActive: live,
      liveExpiresAt: live ? new Date(Date.now() + minutes * 60 * 1000) : undefined,
      location: { type: 'Point', coordinates: coords },
      address: address || '',
    });

    const forPolice = (await withReporter(incident._id)).toObject();
    emitToPolice('new_incident', forPolice, coords);
    res.status(201).json(incident);
  } catch (err) {
    next(err);
  }
};

// GET /api/incidents/police  (police only)
exports.getPoliceIncidents = async (req, res, next) => {
  try {
    const { lat, lng, radius, status, category, urgency } = req.query;
    const filter = {};
    const coords = parseCoords(lat, lng);
    if (coords) filter.location = withinRadius(coords, clampRadius(radius, 25, 200));
    if (['pending', 'seen', 'resolved'].includes(status)) filter.status = status;
    if (CATEGORIES.includes(category)) filter.category = category;
    if (['high', 'medium', 'low'].includes(urgency)) filter.urgency = urgency;

    const incidents = await IncidentReport.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('reporter', 'name phone');
    res.json(incidents);
  } catch (err) {
    next(err);
  }
};

// GET /api/incidents/my-reports  (citizen only)
exports.getMyReports = async (req, res, next) => {
  try {
    const reports = await IncidentReport.find({ reporter: req.user._id }).sort({ createdAt: -1 }).limit(100);
    res.json(reports);
  } catch (err) {
    next(err);
  }
};

async function findIncident(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    bad(res, 'Invalid report id', 404);
    return null;
  }
  const incident = await IncidentReport.findById(req.params.id);
  if (!incident) bad(res, 'Report not found', 404);
  return incident;
}

const stampSeen = (incident, officer) => {
  incident.seenBy = {
    officerId: officer._id,
    officerName: officer.name,
    post: officer.policeDetails && officer.policeDetails.post,
    station: officer.policeDetails && officer.policeDetails.area,
    seenAt: new Date(),
  };
};

// PATCH /api/incidents/:id/seen  (police only)
exports.markSeen = async (req, res, next) => {
  try {
    const incident = await findIncident(req, res);
    if (!incident) return;
    if (incident.status === 'pending') {
      incident.status = 'seen';
      stampSeen(incident, req.user);
      await incident.save();
    }
    emitToUser(incident.reporter, 'incident_seen', incident.toObject());
    const forPolice = (await withReporter(incident._id)).toObject();
    emitToPolice('incident_updated', forPolice, null);
    res.json(forPolice);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/incidents/:id/resolve  (police only)
exports.markResolved = async (req, res, next) => {
  try {
    const incident = await findIncident(req, res);
    if (!incident) return;
    if (!incident.seenBy || !incident.seenBy.seenAt) stampSeen(incident, req.user);
    incident.status = 'resolved';
    incident.resolvedAt = new Date();
    incident.isLiveActive = false;
    await incident.save();
    emitToUser(incident.reporter, 'incident_resolved', incident.toObject());
    const forPolice = (await withReporter(incident._id)).toObject();
    emitToPolice('incident_updated', forPolice, null);
    res.json(forPolice);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/incidents/:id/live-stop  (reporting citizen only)
exports.stopLive = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Invalid report id', 404);
    const incident = await IncidentReport.findOneAndUpdate(
      { _id: req.params.id, reporter: req.user._id },
      { isLiveActive: false },
      { new: true }
    );
    if (!incident) return bad(res, 'Report not found', 404);
    emitToPolice('live_location_update', { incidentId: incident._id, ended: true }, null);
    res.json(incident);
  } catch (err) {
    next(err);
  }
};
