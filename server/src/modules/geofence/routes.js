const express = require('express');
const Geofence = require('../../models/Geofence');
const Pairing = require('../../models/Pairing');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const HttpError = require('../../utils/httpError');

const router = express.Router();

const geofenceSchema = Joi.object({
  patientId: Joi.string().required(),
  centerLat: Joi.number().required(),
  centerLng: Joi.number().required(),
  radiusMeters: Joi.number().min(10).max(10000).required(),
  label: Joi.string().max(100).optional(),
});

router.post('/', authRequired, validateBody(geofenceSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can set geofences');
    }

    const pairing = await Pairing.findOne({
      guardianId: req.user.userId,
      patientId: req.body.patientId,
      status: 'paired',
    });

    if (!pairing) {
      throw new HttpError(403, 'You are not paired with this patient');
    }

    const geofence = await Geofence.findOneAndUpdate(
      { patientId: req.body.patientId },
      {
        patientId: req.body.patientId,
        guardianId: req.user.userId,
        centerLat: req.body.centerLat,
        centerLng: req.body.centerLng,
        radiusMeters: req.body.radiusMeters,
        label: req.body.label || 'Custom Zone',
      },
      { upsert: true, new: true }
    );

    res.json(geofence);
  } catch (error) {
    next(error);
  }
});

router.get('/:patientId', authRequired, async (req, res, next) => {
  try {
    const geofence = await Geofence.findOne({ patientId: req.params.patientId });
    if (!geofence) throw new HttpError(404, 'Geofence not found');
    res.json(geofence);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
