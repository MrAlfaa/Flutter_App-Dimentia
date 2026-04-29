const express = require('express');
const path = require('path');
const MriResult = require('../../models/MriResult');
const { authRequired } = require('../../middleware/auth');
const { predictMri } = require('../../services/predictorService');
const { recomputeRiskForPatient } = require('../../services/riskService');
const { createDiskStorageUpload } = require('../../utils/fileStorage');
const HttpError = require('../../utils/httpError');
const {
  displaySeverityFromHybridScore,
  displaySeverityFromMriClass,
  withDisplaySeverity,
} = require('../../utils/risk');

const router = express.Router();
const upload = createDiskStorageUpload(path.resolve(process.cwd(), 'storage/mri'));

router.post('/upload', authRequired, upload.single('mri'), async (req, res, next) => {
  try {
    const patientId = req.user.role === 'patient' ? req.user.userId : req.body.patientId;
    if (!patientId) throw new HttpError(400, 'patientId is required');
    if (!req.file) throw new HttpError(400, 'MRI file is required as multipart field "mri"');

    const prediction = await predictMri(req.file.path);

    const mri = await MriResult.create({
      patientId,
      filePath: req.file.path,
      classId: prediction.classId,
      classLabel: prediction.classLabel,
      confidence: prediction.confidence,
      mappedRisk: prediction.mappedRisk,
      predictionSource: prediction.predictionSource || 'fallback',
    });

    const riskEvent = await recomputeRiskForPatient(patientId);
    res.status(201).json({
      mri: withDisplaySeverity(mri, displaySeverityFromMriClass(mri.classId)),
      riskEvent: withDisplaySeverity(
        riskEvent,
        riskEvent ? displaySeverityFromHybridScore(riskEvent.weightedScore) : null
      ),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/latest/:patientId', authRequired, async (req, res, next) => {
  try {
    const latest = await MriResult.findOne({ patientId: req.params.patientId }).sort({ createdAt: -1 });
    if (!latest) throw new HttpError(404, 'No MRI result found');
    res.json(withDisplaySeverity(latest, displaySeverityFromMriClass(latest.classId)));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
