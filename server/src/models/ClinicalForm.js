const mongoose = require('mongoose');

const ClinicalFormSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    age: Number,
    bmi: Number,
    educationLevel: Number,
    mmse: Number,
    functionalAssessment: Number,
    memoryComplaints: Number,
    forgetfulness: Number,
    modelProbability: { type: Number, required: true },
    mappedRisk: { type: String, required: true },
    predictionSource: { type: String, enum: ['model', 'fallback'], default: 'fallback' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ClinicalForm', ClinicalFormSchema);
