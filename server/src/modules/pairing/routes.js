const express = require('express');
const { randomUUID } = require('crypto');
const Pairing = require('../../models/Pairing');
const Heartbeat = require('../../models/Heartbeat');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const { createAlert } = require('../../services/alertService');
const HttpError = require('../../utils/httpError');
const env = require('../../config/env');

const router = express.Router();

const joinSchema = Joi.object({
  pairKey: Joi.string().trim().length(8).required(),
});

const requestTrackingSchema = Joi.object({
  patientId: Joi.string().required(),
});

const confirmTrackingSchema = Joi.object({
  pairingId: Joi.string().required(),
  action: Joi.string().valid('approve', 'reject').required(),
});

const disablePairingSchema = Joi.object({
  reason: Joi.string().max(200).optional(),
});

function normalizeTrackingStatus(pairing) {
  if (!pairing || pairing.status !== 'paired') return 'not_requested';
  if (pairing.trackingStatus === 'rejected') return 'rejected';
  return 'approved';
}

function toPublicPairing(pairing) {
  if (!pairing) return null;

  return {
    ...pairing.toObject(),
    trackingStatus: normalizeTrackingStatus(pairing),
  };
}

async function generateUniquePairKey() {
  for (let i = 0; i < 6; i += 1) {
    const pairKey = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    // eslint-disable-next-line no-await-in-loop
    const exists = await Pairing.exists({ pairKey });
    if (!exists) return pairKey;
  }
  throw new HttpError(500, 'Unable to generate unique pairing key. Try again.');
}

router.post('/create-key', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can create pairing keys');
    }

    const activePairing = await Pairing.findOne({
      patientId: req.user.userId,
      status: 'paired',
      guardianId: { $ne: null },
    }).sort({ createdAt: -1 });

    if (activePairing) {
      throw new HttpError(409, 'Disable current pairing before creating a new key.');
    }

    const now = new Date();
    await Pairing.updateMany(
      {
        patientId: req.user.userId,
        status: 'pending',
      },
      {
        $set: {
          status: 'disabled',
          disabledAt: now,
          disabledBy: req.user.userId,
          disableReason: 'replaced-by-new-key',
          expiresAt: now,
        },
      }
    );

    const pairKey = await generateUniquePairKey();
    const expiresAt = new Date(Date.now() + env.pairKeyTtlMinutes * 60 * 1000);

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

    const pairKey = req.body.pairKey.trim().toUpperCase();
    const pairing = await Pairing.findOne({ pairKey });
    if (!pairing) {
      throw new HttpError(404, 'Invalid pairing key');
    }

    if (pairing.status === 'disabled') {
      throw new HttpError(400, 'Pairing key is no longer active');
    }

    if (new Date(pairing.expiresAt).getTime() < Date.now()) {
      throw new HttpError(400, 'Pairing key has expired');
    }

    if (pairing.status === 'paired') {
      if (pairing.guardianId?.toString() === req.user.userId) {
        if (pairing.trackingStatus !== 'approved') {
          pairing.trackingStatus = 'approved';
          pairing.trackingRequestedAt = new Date();
          pairing.trackingRequestedBy = req.user.userId;
          pairing.trackingConfirmedAt = new Date();
          await pairing.save();
        }
        return res.json(toPublicPairing(pairing));
      }
      throw new HttpError(409, 'Pairing key already used');
    }

    pairing.guardianId = req.user.userId;
    pairing.status = 'paired';
    pairing.trackingStatus = 'approved';
    pairing.trackingRequestedAt = new Date();
    pairing.trackingRequestedBy = req.user.userId;
    pairing.trackingConfirmedAt = new Date();
    pairing.disabledAt = null;
    pairing.disabledBy = null;
    pairing.disableReason = null;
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
      return res.json({ message: 'Tracking is automatically enabled for active pairs.', pairing: toPublicPairing(pairing) });
    }

    pairing.trackingStatus = 'approved';
    pairing.trackingRequestedAt = new Date();
    pairing.trackingRequestedBy = req.user.userId;
    pairing.trackingConfirmedAt = new Date();
    await pairing.save();

    res.json({ message: 'Tracking is enabled for this pair.', pairing: toPublicPairing(pairing) });
  } catch (error) {
    next(error);
  }
});

router.get('/pending-requests', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can view pending tracking requests');
    }

    res.json([]);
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

    pairing.trackingStatus = 'approved';
    pairing.trackingConfirmedAt = new Date();
    await pairing.save();

    res.json({
      message: 'Tracking is automatically enabled for paired guardian and patient.',
      pairing: toPublicPairing(pairing),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/disable', authRequired, validateBody(disablePairingSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'patient') {
      throw new HttpError(403, 'Only patients can disable pairing');
    }

    const pairing = await Pairing.findOne({
      patientId: req.user.userId,
      status: 'paired',
      guardianId: { $ne: null },
    }).sort({ createdAt: -1 });

    if (!pairing) {
      throw new HttpError(404, 'No active guardian pairing found');
    }

    const latestHeartbeat = await Heartbeat.findOne({ patientId: req.user.userId }).sort({ createdAt: -1 });
    const disabledAt = new Date();

    pairing.status = 'disabled';
    pairing.trackingStatus = 'not_requested';
    pairing.trackingRequestedAt = null;
    pairing.trackingRequestedBy = null;
    pairing.trackingConfirmedAt = null;
    pairing.disabledAt = disabledAt;
    pairing.disabledBy = req.user.userId;
    pairing.disableReason = req.body.reason || null;
    pairing.expiresAt = disabledAt;
    await pairing.save();

    if (pairing.guardianId) {
      await createAlert({
        patientId: req.user.userId,
        guardianId: pairing.guardianId,
        type: 'pairing-disabled',
        severity: 'warning',
        message: 'Patient disabled device pairing and live tracking.',
        metadata: {
          disabledAt: disabledAt.toISOString(),
          disableReason: req.body.reason || null,
          lastKnownLocation: latestHeartbeat
            ? {
                latitude: latestHeartbeat.latitude,
                longitude: latestHeartbeat.longitude,
                recordedAt: latestHeartbeat.createdAt,
              }
            : null,
        },
      });
    }

    res.json({
      message: 'Pairing disabled successfully.',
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

    const pairing =
      (await Pairing.findOne({ ...query, status: 'paired' })
        .sort({ createdAt: -1 })
        .populate('patientId', 'fullName email')
        .populate('guardianId', 'fullName email')) ||
      (await Pairing.findOne(query)
      .sort({ createdAt: -1 })
      .populate('patientId', 'fullName email')
      .populate('guardianId', 'fullName email'));

    const normalized = toPublicPairing(pairing);
    const isPaired = Boolean(pairing?.status === 'paired');

    res.json({
      paired: isPaired,
      trackingApproved: isPaired && normalized?.trackingStatus === 'approved',
      patientId: normalized?.patientId?._id?.toString() || normalized?.patientId?.toString() || null,
      guardianId: normalized?.guardianId?._id?.toString() || normalized?.guardianId?.toString() || null,
      trackingStatus: normalized?.trackingStatus || 'not_requested',
      status: normalized?.status || null,
      pairing: normalized,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
