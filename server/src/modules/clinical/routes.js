const express = require('express');
const Pairing = require('../../models/Pairing');
const ClinicalForm = require('../../models/ClinicalForm');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const { predictClinical } = require('../../services/predictorService');
const { recomputeRiskForPatient } = require('../../services/riskService');
const HttpError = require('../../utils/httpError');
const {
  displaySeverityFromClinicalProbability,
  displaySeverityFromHybridScore,
  withDisplaySeverity,
} = require('../../utils/risk');

const router = express.Router();

const clinicalSchema = Joi.object({
  patientId: Joi.string().optional(),
  age: Joi.number().min(1).required(),
  bmi: Joi.number().min(5).max(80).required(),
  educationLevel: Joi.number().min(0).max(3).required(),
  mmse: Joi.number().min(0).max(30).required(),
  functionalAssessment: Joi.number().min(0).max(10).required(),
  memoryComplaints: Joi.number().valid(0, 1).required(),
  forgetfulness: Joi.number().valid(0, 1).required(),
});

function normalizeTrackingStatus(pairing) {
  if (!pairing || pairing.status !== 'paired') return 'not_requested';
  if (pairing.trackingStatus === 'rejected') return 'rejected';
  return 'approved';
}

async function guardPatientAccess(req, patientId) {
  if (req.user.role === 'patient') {
    if (patientId !== req.user.userId) {
      throw new HttpError(403, 'Patients can only access their own records');
    }
    return;
  }

  const pairing = await Pairing.findOne({
    patientId,
    guardianId: req.user.userId,
    status: 'paired',
  }).sort({ createdAt: -1 });

  if (!pairing) {
    throw new HttpError(403, 'Guardian is not paired with this patient');
  }

  if (normalizeTrackingStatus(pairing) !== 'approved') {
    throw new HttpError(403, 'Tracking is pending patient approval.');
  }
}

router.post('/', authRequired, validateBody(clinicalSchema), async (req, res, next) => {
  try {
    const patientId = req.user.role === 'patient' ? req.user.userId : req.body.patientId;
    if (!patientId) throw new HttpError(400, 'patientId is required');

    const prediction = await predictClinical(req.body);

    const doc = await ClinicalForm.create({
      patientId,
      age: req.body.age,
      bmi: req.body.bmi,
      educationLevel: req.body.educationLevel,
      mmse: req.body.mmse,
      functionalAssessment: req.body.functionalAssessment,
      memoryComplaints: req.body.memoryComplaints,
      forgetfulness: req.body.forgetfulness,
      modelProbability: prediction.probability,
      mappedRisk: prediction.mappedRisk,
      predictionSource: prediction.predictionSource || 'fallback',
    });

    const riskEvent = await recomputeRiskForPatient(patientId);
    const clinicalDisplay = displaySeverityFromClinicalProbability(doc.modelProbability);
    const hybridDisplay = riskEvent
      ? displaySeverityFromHybridScore(riskEvent.weightedScore)
      : null;

    res.status(201).json({
      clinical: withDisplaySeverity(doc, clinicalDisplay),
      riskEvent: withDisplaySeverity(riskEvent, hybridDisplay),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/trends/:patientId', authRequired, async (req, res, next) => {
  try {
    await guardPatientAccess(req, req.params.patientId);

    const entries = await ClinicalForm.find({ patientId: req.params.patientId })
      .sort({ createdAt: -1 })
      .limit(30);

    res.json(entries.reverse());
  } catch (error) {
    next(error);
  }
});

module.exports = router;
