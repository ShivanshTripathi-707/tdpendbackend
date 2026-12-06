const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isCloudinaryEnabled, getCloudinary } = require('../config/cloudinary');

const EXT = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
};
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

/**
 * Saves an uploaded file (multer memory buffer).
 * Uses Cloudinary when configured, otherwise the local /uploads folder (dev).
 */
async function saveMedia(file, req) {
  if (!file) return { mediaUrl: undefined, mediaType: 'none' };
  const mediaType = file.mimetype.startsWith('video/') ? 'video' : 'image';

  if (isCloudinaryEnabled()) {
    const cloudinary = getCloudinary();
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { resource_type: 'auto', folder: 'traffic-safety-portal' },
        (err, res) => (err ? reject(err) : resolve(res))
      );
      stream.end(file.buffer);
    });
    return { mediaUrl: result.secure_url, mediaType };
  }

  const ext = EXT[file.mimetype] || '';
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), file.buffer);
  return { mediaUrl: `${req.protocol}://${req.get('host')}/uploads/${name}`, mediaType };
}

module.exports = { saveMedia };
