const mongoose = require('mongoose');

const ReportSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    filePath: { type: String, required: true },
    triggerSource: { type: String, enum: ['manual', 'automatic'], default: 'manual' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Report', ReportSchema);
