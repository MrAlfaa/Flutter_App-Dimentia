const multer = require('multer');
const path = require('path');
const { randomUUID } = require('crypto');

function createDiskStorageUpload(targetDir) {
  const storage = multer.diskStorage({
    destination: targetDir,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      cb(null, `${Date.now()}-${randomUUID()}${ext}`);
    },
  });

  return multer({ storage });
}

module.exports = {
  createDiskStorageUpload,
};
