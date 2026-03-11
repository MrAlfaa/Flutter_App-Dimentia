const express = require('express');
const Heartbeat = require('../../models/Heartbeat');
const Pairing = require('../../models/Pairing');
const Geofence = require('../../models/Geofence');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const HttpError = require('../../utils/httpError');
const { createAlert } = require('../../services/alertService');
const { haversineDistanceMeters } = require('../../utils/haversine');

const router = express.Router();

const heartbeatSchema = Joi.object({
  patientId: Joi.string().optional(),
  latitude: Joi.number().required(),
  longitude: Joi.number().required(),
  batteryLevel: Joi.number().min(0).max(100).required(),
});

function normalizeTrackingStatus(pairing) {
  if (!pairing) return 'not_requested';
  if (pairing.trackingStatus) return pairing.trackingStatus;
  return pairing.status === 'paired' ? 'pending' : 'not_requested';
}

async function getAuthorizedPairing({ user, patientId }) {
  if (user.role === 'patient') {
    const pairing = await Pairing.findOne({ patientId: user.userId, status: 'paired' }).sort({ createdAt: -1 });
    if (!pairing) {
      throw new HttpError(403, 'No guardian pairing found. Pair with a guardian first.');
    }
    return pairing;
  }

  const pairing = await Pairing.findOne({
    patientId,
    guardianId: user.userId,
    status: 'paired',
  }).sort({ createdAt: -1 });

  if (!pairing) {
    throw new HttpError(403, 'Guardian is not paired with this patient.');
  }

  return pairing;
}

router.post('/', authRequired, validateBody(heartbeatSchema), async (req, res, next) => {
  try {
    const patientId = req.user.role === 'patient' ? req.user.userId : req.body.patientId;
    if (!patientId) throw new HttpError(400, 'patientId is required');

    const pairing = await getAuthorizedPairing({ user: req.user, patientId });
    if (normalizeTrackingStatus(pairing) !== 'approved') {
      throw new HttpError(403, 'Tracking is not approved by patient yet.');
    }

    const heartbeat = await Heartbeat.create({
      patientId,
      latitude: req.body.latitude,
      longitude: req.body.longitude,
      batteryLevel: req.body.batteryLevel,
    });

    if (req.body.batteryLevel < 15) {
      await createAlert({
        patientId,
        guardianId: pairing?.guardianId,
        type: 'low-battery',
        severity: 'critical',
        message: `Battery critical (${req.body.batteryLevel}%).`,
      });
    }

    const geofence = await Geofence.findOne({ patientId });
    if (geofence) {
      const distance = haversineDistanceMeters(
        req.body.latitude,
        req.body.longitude,
        geofence.centerLat,
        geofence.centerLng
      );
      if (distance > geofence.radiusMeters) {
        await createAlert({
          patientId,
          guardianId: pairing?.guardianId,
          type: 'out-of-zone',
          severity: 'critical',
          message: `Patient moved outside geofence (${distance.toFixed(0)}m > ${geofence.radiusMeters}m).`,
          metadata: { distance, radiusMeters: geofence.radiusMeters, continuousAlarm: true },
        });
      }
    }

    res.status(201).json(heartbeat);
  } catch (error) {
    next(error);
  }
});

router.get('/latest/:patientId', authRequired, async (req, res, next) => {
  try {
    const requestedPatientId = req.params.patientId;

    if (req.user.role === 'patient' && requestedPatientId !== req.user.userId) {
      throw new HttpError(403, 'Patients can only access their own location data');
    }

    const pairing = await getAuthorizedPairing({ user: req.user, patientId: requestedPatientId });
    if (normalizeTrackingStatus(pairing) !== 'approved') {
      throw new HttpError(403, 'Tracking is pending patient approval.');
    }

    const heartbeat = await Heartbeat.findOne({ patientId: requestedPatientId }).sort({ createdAt: -1 });
    if (!heartbeat) throw new HttpError(404, 'No heartbeat found for patient');
    res.json(heartbeat);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
