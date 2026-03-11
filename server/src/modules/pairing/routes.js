const express = require('express');
const { randomUUID } = require('crypto');
const Pairing = require('../../models/Pairing');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const HttpError = require('../../utils/httpError');

const router = express.Router();

const joinSchema = Joi.object({
  pairKey: Joi.string().required(),
});

const requestTrackingSchema = Joi.object({
  patientId: Joi.string().required(),
});

const confirmTrackingSchema = Joi.object({
  pairingId: Joi.string().required(),
  action: Joi.string().valid('approve', 'reject').required(),
});

function normalizeTrackingStatus(pairing) {
  if (!pairing) return 'not_requested';
  if (pairing.trackingStatus) return pairing.trackingStatus;
  return pairing.status === 'paired' ? 'pending' : 'not_requested';
}

function toPublicPairing(pairing) {
  if (!pairing) return null;

  return {
    ...pairing.toObject(),
    trackingStatus: normalizeTrackingStatus(pairing),
  };
}

router.post('/create-key', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can create pairing keys');
    }

    const pairKey = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const pairing = await Pairing.create({
      pairKey,
      patientId: req.user.userId,
      expiresAt,
      trackingStatus: 'not_requested',
    });

    res.status(201).json(toPublicPairing(pairing));
  } catch (error) {
    next(error);
  }
});

router.post('/join', authRequired, validateBody(joinSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can join a pairing key');
    }

    const pairing = await Pairing.findOne({ pairKey: req.body.pairKey });
    if (!pairing) {
      throw new HttpError(404, 'Invalid pairing key');
    }

    if (new Date(pairing.expiresAt).getTime() < Date.now()) {
      throw new HttpError(400, 'Pairing key has expired');
    }

    if (pairing.status === 'paired') {
      if (pairing.guardianId?.toString() === req.user.userId) {
        if (normalizeTrackingStatus(pairing) !== 'approved') {
          pairing.trackingStatus = 'pending';
          pairing.trackingRequestedAt = new Date();
          pairing.trackingRequestedBy = req.user.userId;
          pairing.trackingConfirmedAt = null;
          await pairing.save();
        }
        return res.json(toPublicPairing(pairing));
      }
      throw new HttpError(409, 'Pairing key already used');
    }

    pairing.guardianId = req.user.userId;
    pairing.status = 'paired';
    pairing.trackingStatus = 'pending';
    pairing.trackingRequestedAt = new Date();
    pairing.trackingRequestedBy = req.user.userId;
    pairing.trackingConfirmedAt = null;
    await pairing.save();

    res.json(toPublicPairing(pairing));
  } catch (error) {
    next(error);
  }
});

router.post('/request-tracking', authRequired, validateBody(requestTrackingSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can request tracking');
    }

    const pairing = await Pairing.findOne({
      patientId: req.body.patientId,
      guardianId: req.user.userId,
      status: 'paired',
    }).sort({ createdAt: -1 });

    if (!pairing) {
      throw new HttpError(404, 'No paired patient found for this guardian');
    }

    if (normalizeTrackingStatus(pairing) === 'approved') {
      return res.json({ message: 'Tracking already approved for this pair', pairing: toPublicPairing(pairing) });
    }

    pairing.trackingStatus = 'pending';
    pairing.trackingRequestedAt = new Date();
    pairing.trackingRequestedBy = req.user.userId;
    pairing.trackingConfirmedAt = null;
    await pairing.save();

    res.json({ message: 'Tracking request sent to patient', pairing: toPublicPairing(pairing) });
  } catch (error) {
    next(error);
  }
});

router.get('/pending-requests', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can view pending tracking requests');
    }

    const pending = await Pairing.find({
      patientId: req.user.userId,
      status: 'paired',
      $or: [
        { trackingStatus: 'pending' },
        { trackingStatus: null },
        { trackingStatus: { $exists: false } },
      ],
    })
      .sort({ createdAt: -1 })
      .populate('guardianId', 'fullName email');

    res.json(pending.map((item) => toPublicPairing(item)));
  } catch (error) {
    next(error);
  }
});

router.post('/confirm-tracking', authRequired, validateBody(confirmTrackingSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can confirm tracking');
    }

    const pairing = await Pairing.findById(req.body.pairingId);
    if (!pairing) {
      throw new HttpError(404, 'Pairing request not found');
    }

    if (pairing.patientId.toString() !== req.user.userId) {
      throw new HttpError(403, 'This tracking request does not belong to you');
    }

    pairing.trackingStatus = req.body.action === 'approve' ? 'approved' : 'rejected';
    pairing.trackingConfirmedAt = new Date();
    await pairing.save();

    res.json({
      message: req.body.action === 'approve' ? 'Tracking approved successfully' : 'Tracking request rejected',
      pairing: toPublicPairing(pairing),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/status', authRequired, async (req, res, next) => {
  try {
    const query = req.user.role === 'patient' ? { patientId: req.user.userId } : { guardianId: req.user.userId };
    if (req.user.role === 'guardian' && req.query.patientId) {
      query.patientId = req.query.patientId;
    }

    const pairing = await Pairing.findOne(query)
      .sort({ createdAt: -1 })
      .populate('patientId', 'fullName email')
      .populate('guardianId', 'fullName email');

    const normalized = toPublicPairing(pairing);

    res.json({
      paired: Boolean(pairing?.status === 'paired'),
      trackingApproved: normalized?.trackingStatus === 'approved',
      patientId: normalized?.patientId?._id?.toString() || normalized?.patientId?.toString() || null,
      guardianId: normalized?.guardianId?._id?.toString() || normalized?.guardianId?.toString() || null,
      trackingStatus: normalized?.trackingStatus || 'not_requested',
      pairing: normalized,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
