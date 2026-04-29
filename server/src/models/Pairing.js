const mongoose = require('mongoose');

const PairingSchema = new mongoose.Schema(
  {
    pairKey: { type: String, required: true, unique: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    guardianId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['pending', 'paired', 'disabled'], default: 'pending' },
    trackingStatus: {
      type: String,
      enum: ['not_requested', 'pending', 'approved', 'rejected'],
      default: 'not_requested',
    },
    trackingRequestedAt: { type: Date, default: null },
    trackingConfirmedAt: { type: Date, default: null },
    trackingRequestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true },
    disabledAt: { type: Date, default: null },
    disabledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    disableReason: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Pairing', PairingSchema);
