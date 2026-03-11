const express = require('express');
const Pairing = require('../../models/Pairing');
const RiskEvent = require('../../models/RiskEvent');
const { authRequired } = require('../../middleware/auth');
const HttpError = require('../../utils/httpError');

const router = express.Router();

function normalizeTrackingStatus(pairing) {
  if (!pairing) return 'not_requested';
  if (pairing.trackingStatus) return pairing.trackingStatus;
  return pairing.status === 'paired' ? 'pending' : 'not_requested';
}

async function guardPatientAccess(req, patientId) {
  if (req.user.role === 'patient') {
    if (patientId !== req.user.userId) {
      throw new HttpError(403, 'Patients can only access their own risk data');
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

router.get('/current/:patientId', authRequired, async (req, res, next) => {
  try {
    await guardPatientAccess(req, req.params.patientId);
    const event = await RiskEvent.findOne({ patientId: req.params.patientId }).sort({ createdAt: -1 });
    if (!event) throw new HttpError(404, 'No risk data found');
    res.json(event);
  } catch (error) {
    next(error);
  }
});

router.get('/history/:patientId', authRequired, async (req, res, next) => {
  try {
    await guardPatientAccess(req, req.params.patientId);
    const history = await RiskEvent.find({ patientId: req.params.patientId })
      .sort({ createdAt: -1 })
      .limit(60);
    res.json(history);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
