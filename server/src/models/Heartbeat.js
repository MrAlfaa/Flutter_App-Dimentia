const mongoose = require('mongoose');

const HeartbeatSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    batteryLevel: { type: Number, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Heartbeat', HeartbeatSchema);
