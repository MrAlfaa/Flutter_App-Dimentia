const mongoose = require('mongoose');

const GeofenceSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    guardianId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    centerLat: { type: Number, required: true },
    centerLng: { type: Number, required: true },
    radiusMeters: { type: Number, required: true },
    label: { type: String, default: 'Default Zone' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Geofence', GeofenceSchema);
