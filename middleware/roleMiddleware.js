exports.isPolice = (req, res, next) => {
  if (req.user && req.user.role === 'police') return next();
  res.status(403).json({ message: 'Police accounts only' });
};

exports.isCitizen = (req, res, next) => {
  if (req.user && req.user.role === 'citizen') return next();
  res.status(403).json({ message: 'Citizen accounts only' });
};
