const Alert = require('../models/Alert');
const { getIo } = require('../config/socket');

async function createAlert({ patientId, guardianId = null, type, severity = 'info', message, metadata = {} }) {
  const alert = await Alert.create({
    patientId,
    guardianId,
    type,
    severity,
    message,
    metadata,
  });

  const io = getIo();
  if (io) {
    io.to(`guardian:${guardianId || 'all'}`).emit('alert:new', alert);
    io.to(`patient:${patientId}`).emit('alert:new', alert);
  }

  return alert;
}

module.exports = {
  createAlert,
};
