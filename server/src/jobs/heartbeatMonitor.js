const cron = require('node-cron');
const Heartbeat = require('../models/Heartbeat');
const Pairing = require('../models/Pairing');
const env = require('../config/env');
const { createAlert } = require('../services/alertService');

let monitorTask = null;

function startHeartbeatMonitor() {
  if (monitorTask) return;

  monitorTask = cron.schedule('*/1 * * * *', async () => {
    const pairings = await Pairing.find({ status: 'paired' }).select('patientId guardianId');

    await Promise.all(
      pairings.map(async (pairing) => {
        const latest = await Heartbeat.findOne({ patientId: pairing.patientId }).sort({ createdAt: -1 });
        if (!latest) return;

        const diffMinutes = (Date.now() - new Date(latest.createdAt).getTime()) / (1000 * 60);
        if (diffMinutes > env.heartbeatStaleMinutes) {
          await createAlert({
            patientId: pairing.patientId,
            guardianId: pairing.guardianId,
            type: 'connection-lost',
            severity: 'critical',
            message: `Critical connection lost: last heartbeat ${Math.floor(diffMinutes)} minutes ago.`,
          });
        }
      })
    );
  });
}

module.exports = {
  startHeartbeatMonitor,
};
