const express = require('express');
const fs = require('fs');
const path = require('path');
const User = require('../../models/User');
const MriResult = require('../../models/MriResult');
const ClinicalForm = require('../../models/ClinicalForm');
const Alert = require('../../models/Alert');
const Pairing = require('../../models/Pairing');
const Report = require('../../models/Report');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const { generateReport } = require('../../services/reportService');
const { getClinicalModelReportSummary } = require('../../services/predictorService');
const { createAlert } = require('../../services/alertService');
const HttpError = require('../../utils/httpError');

const router = express.Router();

const generateSchema = Joi.object({
  patientId: Joi.string().required(),
  triggerSource: Joi.string().valid('manual', 'automatic').default('manual'),
});

router.post('/generate', authRequired, validateBody(generateSchema), async (req, res, next) => {
  try {
    const patient = await User.findById(req.body.patientId);
    if (!patient) throw new HttpError(404, 'Patient not found');

    const [mriResult, clinicalForms, incidents] = await Promise.all([
      MriResult.findOne({ patientId: req.body.patientId }).sort({ createdAt: -1 }),
      ClinicalForm.find({ patientId: req.body.patientId }).sort({ createdAt: -1 }).limit(30),
      Alert.find({ patientId: req.body.patientId, type: 'out-of-zone' }).sort({ createdAt: -1 }).limit(30),
    ]);

    const filePath = await generateReport({
      patient,
      mriResult,
      clinicalForms,
      incidents,
      clinicalModelSummary: getClinicalModelReportSummary(),
    });

    const report = await Report.create({
      patientId: req.body.patientId,
      generatedBy: req.user.userId,
      filePath,
      triggerSource: req.body.triggerSource,
    });

    const downloadUrl = `/api/reports/${report._id}/download`;
    let guardianId = null;
    if (req.user.role === 'guardian') {
      guardianId = req.user.userId;
    } else {
      const pairing = await Pairing.findOne({ patientId: req.body.patientId, status: 'paired' }).sort({ createdAt: -1 });
      guardianId = pairing?.guardianId || null;
    }

    await createAlert({
      patientId: req.body.patientId,
      guardianId,
      type: 'report-generated',
      severity: 'info',
      message: `Report generated (${req.body.triggerSource}). Download and share with neurologist.`,
      metadata: {
        reportId: report._id,
        downloadUrl,
        triggerSource: req.body.triggerSource,
      },
    });

    res.status(201).json({
      report,
      downloadUrl,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/download', authRequired, async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) throw new HttpError(404, 'Report not found');
    if (!fs.existsSync(report.filePath)) {
      throw new HttpError(404, 'Report file missing from local storage');
    }

    res.download(path.resolve(report.filePath));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
