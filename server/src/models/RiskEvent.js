const mongoose = require('mongoose');

const RiskEventSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mriRisk: String,
    clinicalRisk: String,
    hybridRisk: { type: String, required: true, index: true },
    weightedScore: Number,
    highStreakDays: { type: Number, default: 0 },
    reason: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('RiskEvent', RiskEventSchema);
