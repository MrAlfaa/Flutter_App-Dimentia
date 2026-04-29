const express = require('express');
const Alert = require('../../models/Alert');
const Pairing = require('../../models/Pairing');
const User = require('../../models/User');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const { createAlert } = require('../../services/alertService');
const HttpError = require('../../utils/httpError');

const router = express.Router();
const ackAllSchema = Joi.object({
  patientId: Joi.string().optional(),
});

async function ensureGuardianPairing(guardianId, patientId) {
  const pairing = await Pairing.findOne({
    guardianId,
    patientId,
    status: 'paired',
  }).sort({ createdAt: -1 });

  if (!pairing) {
    throw new HttpError(403, 'Guardian is not paired with this patient');
  }
}

router.get('/', authRequired, async (req, res, next) => {
  try {
    const patientId = req.query.patientId;
    const query = {};

    if (req.user.role === 'patient') {
      query.patientId = req.user.userId;
    } else {
      query.guardianId = req.user.userId;
      if (patientId) {
        await ensureGuardianPairing(req.user.userId, patientId);
        query.patientId = patientId;
      }
    }

    const alerts = await Alert.find(query).sort({ createdAt: -1 }).limit(100);
    res.json(alerts);
  } catch (error) {
    next(error);
  }
});

router.post('/:id/ack', authRequired, async (req, res, next) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) throw new HttpError(404, 'Alert not found');

    if (req.user.role === 'patient' && alert.patientId.toString() !== req.user.userId) {
      throw new HttpError(403, 'Cannot acknowledge alerts for another patient');
    }

    if (req.user.role === 'guardian' && alert.guardianId?.toString() !== req.user.userId) {
      throw new HttpError(403, 'Cannot acknowledge alerts for another guardian');
    }

    alert.acknowledged = true;
    await alert.save();
    res.json(alert);
  } catch (error) {
    next(error);
  }
});

router.post('/ack-all', authRequired, validateBody(ackAllSchema), async (req, res, next) => {
  try {
    const patientId = req.body.patientId;
    const query = { acknowledged: false };

    if (req.user.role === 'patient') {
      query.patientId = req.user.userId;
    } else {
      query.guardianId = req.user.userId;
      if (patientId) {
        await ensureGuardianPairing(req.user.userId, patientId);
        query.patientId = patientId;
      }
    }

    const result = await Alert.updateMany(query, { $set: { acknowledged: true } });
    res.json({
      acknowledgedCount: result.modifiedCount || 0,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/sos', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can trigger SOS');
    }

    const pairing = await Pairing.findOne({
      patientId: req.user.userId,
      status: 'paired',
      guardianId: { $ne: null },
    })
      .sort({ createdAt: -1 })
      .populate('guardianId', 'fullName');

    if (!pairing || !pairing.guardianId) {
      throw new HttpError(400, 'No paired guardian available to receive SOS');
    }

    const patient = await User.findById(req.user.userId).select('fullName');
    const patientName = patient?.fullName || 'Patient';

    const alert = await createAlert({
      patientId: req.user.userId,
      guardianId: pairing.guardianId._id,
      type: 'sos',
      severity: 'critical',
      message: `${patientName} triggered an emergency SOS alert.`,
      metadata: {
        source: 'patient-sos',
        triggeredAt: new Date().toISOString(),
      },
    });

    res.status(201).json({
      message: 'SOS alert sent to guardian.',
      alertId: alert._id,
      guardianName: pairing.guardianId.fullName || null,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
