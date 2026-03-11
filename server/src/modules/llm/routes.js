const express = require('express');
const RiskEvent = require('../../models/RiskEvent');
const ClinicalForm = require('../../models/ClinicalForm');
const MriResult = require('../../models/MriResult');
const Pairing = require('../../models/Pairing');
const ChatLog = require('../../models/ChatLog');
const { authRequired } = require('../../middleware/auth');
const { Joi, validateBody } = require('../../middleware/validate');
const { runGuardianAnalysis } = require('../../services/llmService');
const { createAlert } = require('../../services/alertService');
const HttpError = require('../../utils/httpError');

const router = express.Router();

const trendSchema = Joi.object({
  patientId: Joi.string().required(),
});

const querySchema = Joi.object({
  patientId: Joi.string().required(),
  query: Joi.string().min(5).max(400).required(),
});

const historyQuerySchema = Joi.object({
  patientId: Joi.string().required(),
  limit: Joi.number().integer().min(1).max(300).default(100),
});

function normalizeTrackingStatus(pairing) {
  if (!pairing) return 'not_requested';
  if (pairing.trackingStatus) return pairing.trackingStatus;
  return pairing.status === 'paired' ? 'pending' : 'not_requested';
}

function average(values) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length;
}

function formatDelta(delta) {
  if (!Number.isFinite(delta)) return '0.00';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(2)}`;
}

function describeTrend(delta, positiveIsWorse) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.05) return 'stable';
  if (positiveIsWorse) {
    return delta > 0 ? 'worsening' : 'improving';
  }
  return delta < 0 ? 'worsening' : 'improving';
}

function buildFallbackSummary({ query, forms, events, mri }) {
  if (forms.length === 0 && events.length === 0 && !mri) {
    return 'No clinical or MRI records are available yet. Add a daily check-in or MRI upload, then ask again for trend insights.';
  }

  const q = String(query || '').toLowerCase();
  const latestForm = forms[0];
  const latestEvent = events[0];
  const recent = forms.slice(0, Math.min(4, forms.length));
  const previous = forms.slice(4, Math.min(8, forms.length));
  const avgRecentProb = average(recent.map((f) => f.modelProbability));
  const avgPreviousProb = average(previous.map((f) => f.modelProbability));
  const avgRecentMmse = average(recent.map((f) => f.mmse));
  const avgPreviousMmse = average(previous.map((f) => f.mmse));
  const avgRecentFunctional = average(recent.map((f) => f.functionalAssessment));
  const avgPreviousFunctional = average(previous.map((f) => f.functionalAssessment));

  const lines = ['Cloud AI is temporarily unavailable, so this is a local evidence-based summary.'];

  const asksComparison =
    q.includes('compare') ||
    q.includes('compared') ||
    q.includes('more') ||
    q.includes('week') ||
    q.includes('month') ||
    q.includes('trend');
  const asksMri = q.includes('mri') || q.includes('scan') || q.includes('image');
  const asksRisk = q.includes('risk') || q.includes('critical') || q.includes('high');
  const asksMemory = q.includes('confus') || q.includes('forget') || q.includes('memory');

  if (asksComparison && recent.length && previous.length) {
    const probDelta = Number(avgRecentProb || 0) - Number(avgPreviousProb || 0);
    const mmseDelta = Number(avgRecentMmse || 0) - Number(avgPreviousMmse || 0);
    const functionalDelta = Number(avgRecentFunctional || 0) - Number(avgPreviousFunctional || 0);

    lines.push(
      `Comparison using recent ${recent.length} vs prior ${previous.length} entries:`,
      `Clinical probability changed by ${formatDelta(probDelta)} (${describeTrend(probDelta, true)}).`,
      `MMSE changed by ${formatDelta(mmseDelta)} (${describeTrend(mmseDelta, false)}).`,
      `Functional score changed by ${formatDelta(functionalDelta)} (${describeTrend(functionalDelta, false)}).`
    );
  }

  if (asksMemory && latestForm) {
    lines.push(
      `Most recent memory-related inputs: MemoryComplaints=${latestForm.memoryComplaints}, Forgetfulness=${latestForm.forgetfulness}, clinical risk=${latestForm.mappedRisk}.`
    );
  }

  if ((asksRisk || !asksMri) && latestEvent) {
    lines.push(`Latest hybrid risk is ${latestEvent.hybridRisk} with streak ${latestEvent.highStreakDays || 0}.`);
  }

  if ((asksMri || !latestEvent) && mri) {
    lines.push(
      `Latest MRI indicates ${mri.classLabel} at ${Math.round(Number(mri.confidence || 0) * 100)}% confidence (${mri.mappedRisk}).`
    );
  }

  if (!asksComparison && latestForm) {
    lines.push(
      `Latest clinical: MMSE ${latestForm.mmse}, Functional ${latestForm.functionalAssessment}, Probability ${Number(latestForm.modelProbability).toFixed(2)} (${latestForm.mappedRisk}).`
    );
  }

  if (forms.length && Number.isFinite(avgRecentProb)) {
    lines.push(`Recent average clinical probability (${recent.length} entries): ${Number(avgRecentProb).toFixed(2)}.`);
  }

  lines.push('Recommendation: continue daily check-ins and arrange a doctor review if worsening patterns continue.');
  return lines.join(' ');
}

async function ensureGuardianPairingAccess(guardianId, patientId, { requireTrackingApproval = true } = {}) {
  const pairing = await Pairing.findOne({
    guardianId,
    patientId,
    status: 'paired',
  }).sort({ createdAt: -1 });

  if (!pairing) {
    throw new HttpError(403, 'Guardian is not paired with this patient.');
  }

  if (requireTrackingApproval) {
    const trackingStatus = normalizeTrackingStatus(pairing);
    if (trackingStatus !== 'approved') {
      throw new HttpError(403, 'Tracking is pending patient approval.');
    }
  }

  return pairing;
}

router.get('/chat-history', authRequired, async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can view chat history');
    }

    const { error, value } = historyQuerySchema.validate(req.query, { abortEarly: false });
    if (error) {
      throw new HttpError(400, error.details.map((d) => d.message).join(', '));
    }

    await ensureGuardianPairingAccess(req.user.userId, value.patientId, { requireTrackingApproval: false });

    const logs = await ChatLog.find({
      patientId: value.patientId,
      guardianId: req.user.userId,
    })
      .sort({ createdAt: -1 })
      .limit(value.limit);

    const ordered = logs.reverse().map((log) => ({
      id: log._id,
      query: log.query,
      response: log.response,
      source: log.source || 'cloud',
      createdAt: log.createdAt,
    }));

    res.json(ordered);
  } catch (error) {
    next(error);
  }
});

router.post('/trend-analysis', authRequired, validateBody(trendSchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can run trend analysis');
    }

    await ensureGuardianPairingAccess(req.user.userId, req.body.patientId, { requireTrackingApproval: false });

    const riskEvents = await RiskEvent.find({ patientId: req.body.patientId })
      .sort({ createdAt: -1 })
      .limit(3);

    if (riskEvents.length < 3 || !riskEvents.every((r) => ['high', 'critical'].includes(r.hybridRisk))) {
      throw new HttpError(400, 'Trend analysis requires 3 recent high/critical risk events');
    }

    const [latestMri, forms] = await Promise.all([
      MriResult.findOne({ patientId: req.body.patientId }).sort({ createdAt: -1 }),
      ClinicalForm.find({ patientId: req.body.patientId }).sort({ createdAt: -1 }).limit(3),
    ]);

    const prompt = `The patient has 3 consecutive high-risk days. Latest MRI: ${latestMri?.classLabel || 'N/A'} (${latestMri?.mappedRisk || 'N/A'}). Last forms: ${forms
      .map((f) => `MMSE ${f.mmse}, Functional ${f.functionalAssessment}, Probability ${f.modelProbability}`)
      .join(' | ')}. Explain risk in guardian-friendly language and suggest next action.`;

    let response;
    let source;
    try {
      response = await runGuardianAnalysis(prompt);
      source = 'cloud';
    } catch (_error) {
      response = buildFallbackSummary({ query: 'Trend analysis', forms, events: riskEvents, mri: latestMri });
      source = 'fallback';
    }

    const pairing = await Pairing.findOne({ patientId: req.body.patientId, status: 'paired' }).sort({ createdAt: -1 });
    await createAlert({
      patientId: req.body.patientId,
      guardianId: pairing?.guardianId,
      type: 'llm-trend-analysis',
      severity: 'warning',
      message: response,
      metadata: { source: 'trend-analysis', llmSource: source },
    });

    res.json({ response, source });
  } catch (error) {
    next(error);
  }
});

router.post('/query-records', authRequired, validateBody(querySchema), async (req, res, next) => {
  try {
    if (req.user.role !== 'guardian') {
      throw new HttpError(403, 'Only guardians can query record insights');
    }

    await ensureGuardianPairingAccess(req.user.userId, req.body.patientId, { requireTrackingApproval: false });

    const [forms, events, latestMri] = await Promise.all([
      ClinicalForm.find({ patientId: req.body.patientId }).sort({ createdAt: -1 }).limit(12),
      RiskEvent.find({ patientId: req.body.patientId }).sort({ createdAt: -1 }).limit(12),
      MriResult.findOne({ patientId: req.body.patientId }).sort({ createdAt: -1 }),
    ]);

    const context = {
      forms: forms.map((f) => ({
        date: f.createdAt,
        mmse: f.mmse,
        functional: f.functionalAssessment,
        probability: f.modelProbability,
        risk: f.mappedRisk,
      })),
      events: events.map((e) => ({
        date: e.createdAt,
        hybridRisk: e.hybridRisk,
        streak: e.highStreakDays,
      })),
      latestMri: latestMri
        ? {
            date: latestMri.createdAt,
            classLabel: latestMri.classLabel,
            confidence: latestMri.confidence,
            risk: latestMri.mappedRisk,
          }
        : null,
    };

    const prompt = `Question: ${req.body.query}\n\nPatient context JSON:\n${JSON.stringify(context)}`;

    let response;
    let source;
    try {
      response = await runGuardianAnalysis(prompt);
      source = 'cloud';
    } catch (_error) {
      response = buildFallbackSummary({
        query: req.body.query,
        forms,
        events,
        mri: latestMri,
      });
      source = 'fallback';
    }

    const log = await ChatLog.create({
      patientId: req.body.patientId,
      guardianId: req.user.userId,
      query: req.body.query,
      response,
      source,
    });

    res.json({ response, logId: log._id, source });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
