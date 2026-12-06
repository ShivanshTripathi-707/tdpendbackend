const EARTH_RADIUS_KM = 6378.1;

/** Returns [lng, lat] or null when invalid. */
const parseCoords = (lat, lng) => {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) return null;
  return [ln, la];
};

/** MongoDB $geoWithin clause for a circle on a sphere. */
const withinRadius = (coords, radiusKm) => ({
  $geoWithin: { $centerSphere: [coords, radiusKm / EARTH_RADIUS_KM] },
});

const clampRadius = (value, fallback, max = 100) => {
  const r = Number(value);
  if (!Number.isFinite(r) || r <= 0) return fallback;
  return Math.min(r, max);
};

module.exports = { parseCoords, withinRadius, clampRadius, EARTH_RADIUS_KM };
