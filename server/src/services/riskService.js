const ClinicalForm = require('../models/ClinicalForm');
const MriResult = require('../models/MriResult');
const RiskEvent = require('../models/RiskEvent');
const Pairing = require('../models/Pairing');
const Alert = require('../models/Alert');
const User = require('../models/User');
const Report = require('../models/Report');
const { computeHybridRisk } = require('../utils/risk');
const { createAlert } = require('./alertService');
const { runGuardianAnalysis } = require('./llmService');
const { generateReport } = require('./reportService');
const { getClinicalModelReportSummary } = require('./predictorService');

async function buildAutomaticReport({ patientId, guardianId }) {
  try {
    const patient = await User.findById(patientId);
    if (!patient) return null;

    const [mriResult, clinicalForms, incidents] = await Promise.all([
      MriResult.findOne({ patientId }).sort({ createdAt: -1 }),
      ClinicalForm.find({ patientId }).sort({ createdAt: -1 }).limit(30),
      Alert.find({ patientId, type: 'out-of-zone' }).sort({ createdAt: -1 }).limit(30),
    ]);

    const filePath = await generateReport({
      patient,
      mriResult,
      clinicalForms,
      incidents,
      clinicalModelSummary: getClinicalModelReportSummary(),
    });

    return Report.create({
      patientId,
      generatedBy: guardianId || patientId,
      filePath,
      triggerSource: 'automatic',
    });
  } catch (error) {
    console.warn(`[risk] Automatic report generation failed: ${error.message}`);
    return null;
  }
}

async function recomputeRiskForPatient(patientId) {
  const [latestClinical, latestMri, pairing] = await Promise.all([
    ClinicalForm.findOne({ patientId }).sort({ createdAt: -1 }),
    MriResult.findOne({ patientId }).sort({ createdAt: -1 }),
    Pairing.findOne({ patientId, status: 'paired' }).sort({ createdAt: -1 }),
  ]);

  if (!latestClinical || !latestMri) {
    return null;
  }

  const risk = computeHybridRisk({
    mriClass: latestMri.classId,
    clinicalProbability: latestClinical.modelProbability,
  });

  const previous = await RiskEvent.findOne({ patientId }).sort({ createdAt: -1 });
  let highStreakDays = 0;

  if (['high', 'critical'].includes(risk.hybridRisk)) {
    highStreakDays = previous && ['high', 'critical'].includes(previous.hybridRisk)
      ? previous.highStreakDays + 1
      : 1;
  }

  const event = await RiskEvent.create({
    patientId,
    mriRisk: risk.mriRisk,
    clinicalRisk: risk.clinicalRisk,
    hybridRisk: risk.hybridRisk,
    weightedScore: risk.weightedScore,
    highStreakDays,
    reason: `MRI:${risk.mriRisk} + Clinical:${risk.clinicalRisk}`,
  });

  if (highStreakDays === 3) {
    const [latestMri, recentForms] = await Promise.all([
      MriResult.findOne({ patientId }).sort({ createdAt: -1 }),
      ClinicalForm.find({ patientId }).sort({ createdAt: -1 }).limit(3),
    ]);

    const llmPrompt = `The patient shows consecutive high dementia risk trends.
Latest MRI: ${latestMri?.classLabel || 'Unknown'} (${latestMri?.mappedRisk || 'Unknown'}).
Last 3 clinical forms: ${recentForms
      .map(
        (f) =>
          `MMSE ${f.mmse}, Functional ${f.functionalAssessment}, Probability ${f.modelProbability}, Risk ${f.mappedRisk}`
      )
      .join(' | ')}.
Explain the risk in guardian-friendly language and advise whether doctor review is needed.`;

    let llmMessage = 'Patient has high/critical risk for 3 consecutive analyses. Doctor review recommended.';
    try {
      llmMessage = await runGuardianAnalysis(llmPrompt);
    } catch (_error) {
      // Keep fallback message if LLM call fails.
    }

    const report = await buildAutomaticReport({
      patientId,
      guardianId: pairing?.guardianId?.toString() || null,
    });

    await createAlert({
      patientId,
      guardianId: pairing?.guardianId || null,
      type: 'high-risk-streak',
      severity: 'critical',
      message: llmMessage,
      metadata: {
        highStreakDays,
        eventId: event._id,
        reportId: report?._id || null,
      },
    });

    if (report?._id) {
      await createAlert({
        patientId,
        guardianId: pairing?.guardianId || null,
        type: 'report-generated',
        severity: 'info',
        message: 'Automatic cognitive risk report generated. Download and share with neurologist.',
        metadata: {
          reportId: report._id,
          downloadUrl: `/api/reports/${report._id}/download`,
          triggerSource: 'automatic',
          source: 'high-risk-streak',
        },
      });
    }
  }

  return event;
}

async function getCurrentRisk(patientId) {
  return RiskEvent.findOne({ patientId }).sort({ createdAt: -1 });
}

module.exports = {
  recomputeRiskForPatient,
  getCurrentRisk,
};
