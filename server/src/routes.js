const express = require('express');
const authRoutes = require('./modules/auth/routes');
const pairingRoutes = require('./modules/pairing/routes');
const heartbeatRoutes = require('./modules/heartbeats/routes');
const geofenceRoutes = require('./modules/geofence/routes');
const clinicalRoutes = require('./modules/clinical/routes');
const mriRoutes = require('./modules/mri/routes');
const riskRoutes = require('./modules/risk/routes');
const alertRoutes = require('./modules/alerts/routes');
const llmRoutes = require('./modules/llm/routes');
const reportRoutes = require('./modules/reports/routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/pairing', pairingRoutes);
router.use('/heartbeats', heartbeatRoutes);
router.use('/geofence', geofenceRoutes);
router.use('/clinical-form', clinicalRoutes);
router.use('/mri', mriRoutes);
router.use('/risk', riskRoutes);
router.use('/alerts', alertRoutes);
router.use('/llm', llmRoutes);
router.use('/reports', reportRoutes);

module.exports = router;
