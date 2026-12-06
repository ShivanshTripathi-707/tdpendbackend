const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const IncidentReport = require('../models/IncidentReport');
const { parseCoords, EARTH_RADIUS_KM } = require('../utils/geo');

let io;

const toRad = (d) => (d * Math.PI) / 180;
function distanceKm([lng1, lat1], [lng2, lat2]) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Send an event to police sockets whose registered radius covers `coords` ([lng, lat]). */
async function emitToPolice(event, payload, coords) {
  if (!io) return;
  const sockets = await io.in('police').fetchSockets();
  for (const s of sockets) {
    const j = s.data.jurisdiction;
    if (!coords || !j || distanceKm(j.coordinates, coords) <= j.radius) s.emit(event, payload);
  }
}

function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(','), credentials: true },
  });

  // Authenticate every socket with the same JWT used by the REST API
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('role name isVerified policeDetails');
      if (!user || !user.isVerified) return next(new Error('Not authorized'));
      socket.data.user = {
        id: user._id.toString(),
        role: user.role,
        name: user.name,
        policeDetails: user.policeDetails,
      };
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.data.user;
    socket.join(`user:${u.id}`);

    if (u.role === 'police') {
      socket.join('police');

      // payload: { lat, lng, radius }  (radius in km)
      socket.on('join_jurisdiction', (payload = {}) => {
        const coords = parseCoords(payload.lat, payload.lng);
        const radius = Math.min(Math.max(Number(payload.radius) || 25, 1), 200);
        socket.data.jurisdiction = coords ? { coordinates: coords, radius } : undefined;
        const d = u.policeDetails || {};
        if (d.state && d.area) socket.join(`police:${d.state}:${d.area}`.toLowerCase());
      });
    }

    if (u.role === 'citizen') {
      let lastUpdate = 0;
      // payload: { incidentId, lat, lng }
      socket.on('live_location_update', async (payload = {}) => {
        try {
          const now = Date.now();
          if (now - lastUpdate < 2000) return; // throttle to one update / 2s
          lastUpdate = now;

          const coords = parseCoords(payload.lat, payload.lng);
          if (!coords || !payload.incidentId) return;

          const incident = await IncidentReport.findOne({
            _id: payload.incidentId,
            reporter: u.id,
            isLiveActive: true,
          });
          if (!incident) return;

          if (incident.liveExpiresAt && incident.liveExpiresAt < new Date()) {
            incident.isLiveActive = false;
            await incident.save();
            socket.emit('live_ended', { incidentId: incident._id });
            emitToPolice('live_location_update', { incidentId: incident._id, ended: true }, null);
            return;
          }

          incident.location = { type: 'Point', coordinates: coords };
          await incident.save();
          emitToPolice(
            'live_location_update',
            { incidentId: incident._id, coordinates: coords, at: new Date().toISOString() },
            coords
          );
        } catch (err) {
          console.error('live_location_update failed:', err.message);
        }
      });
    }
  });

  return io;
}

module.exports = { initSocket, emitToPolice, emitToUser };
