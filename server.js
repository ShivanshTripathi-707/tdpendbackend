require('dotenv').config();
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const connectDB = require('./config/db');
const { initSocket } = require('./socket/socketHandler');

for (const key of ['MONGO_URI', 'JWT_SECRET']) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in server/.env. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const dns = require("dns")

dns.setServers([
  '1.1.1.1',
  '8.8.8.8'
])

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: (process.env.CLIENT_URL || 'http://localhost:5173').split(','), credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/incidents', require('./routes/incidentRoutes'));
app.use('/api/posts', require('./routes/postRoutes'));
app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.use('/api', (_req, res) => res.status(404).json({ message: 'Route not found' }));

// Central error handler (multer errors, Mongo duplicate keys, etc.)
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.code === 11000) return res.status(409).json({ message: 'That value is already registered' });
  if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
  if (err.name === 'MulterError' || /allowed/.test(err.message || '')) {
    return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 25 MB' : err.message });
  }
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on the server' });
});

initSocket(server);

const PORT = process.env.PORT || 5000;
connectDB()
  .then(() => server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('Could not start server:', err.message);
    process.exit(1);
  });
