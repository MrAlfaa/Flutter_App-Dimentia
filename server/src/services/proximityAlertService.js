const Alert = require('../models/Alert');
const env = require('../config/env');
const { haversineDistanceMeters } = require('../utils/haversine');
const { createAlert } = require('./alertService');

function resolveDistancePeriod(date = new Date()) {
  const hour = date.getHours();
  const dayStart = env.distanceDayStartHour;
  const nightStart = env.distanceNightStartHour;
  const isDay = hour >= dayStart && hour < nightStart;
  return isDay ? 'day' : 'night';
}

function resolveDistanceThresholdMeters(period) {
  return period === 'day' ? env.distanceDayThresholdMeters : env.distanceNightThresholdMeters;
}

async function evaluateDistanceSafety({
  patientId,
  guardianId,
  patientHeartbeat,
  guardianHeartbeat,
}) {
  if (!patientHeartbeat || !guardianHeartbeat || !guardianId || !patientId) {
    return { triggered: false, reason: 'missing-heartbeat' };
  }

  const now = new Date();
  const period = resolveDistancePeriod(now);
  const thresholdMeters = resolveDistanceThresholdMeters(period);
  const distanceMeters = haversineDistanceMeters(
    Number(patientHeartbeat.latitude),
    Number(patientHeartbeat.longitude),
    Number(guardianHeartbeat.latitude),
    Number(guardianHeartbeat.longitude)
  );

  if (!Number.isFinite(distanceMeters) || distanceMeters <= thresholdMeters) {
    return { triggered: false, reason: 'below-threshold', distanceMeters, thresholdMeters, period };
  }

  const cooldownStart = new Date(now.getTime() - env.distanceAlertCooldownMinutes * 60 * 1000);
  const recentAlert = await Alert.findOne({
    patientId,
    guardianId,
    type: 'distance-threshold',
    createdAt: { $gte: cooldownStart },
  }).sort({ createdAt: -1 });

  if (recentAlert) {
    return { triggered: false, reason: 'cooldown', distanceMeters, thresholdMeters, period };
  }

  await createAlert({
    patientId,
    guardianId,
    type: 'distance-threshold',
    severity: 'critical',
    message: `Distance alert: patient is ${distanceMeters.toFixed(0)}m away (limit ${thresholdMeters}m during ${period}time).`,
    metadata: {
      distanceMeters,
      thresholdMeters,
      period,
      patientHeartbeatAt: patientHeartbeat.createdAt,
      guardianHeartbeatAt: guardianHeartbeat.createdAt,
    },
  });

  return { triggered: true, distanceMeters, thresholdMeters, period };
}

module.exports = {
  evaluateDistanceSafety,
};
