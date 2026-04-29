const mongoose = require('mongoose');

const MriResultSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    filePath: { type: String, required: true },
    classId: { type: Number, required: true },
    classLabel: { type: String, required: true },
    confidence: { type: Number, required: true },
    mappedRisk: { type: String, required: true },
    predictionSource: { type: String, enum: ['model', 'fallback'], default: 'fallback' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MriResult', MriResultSchema);
