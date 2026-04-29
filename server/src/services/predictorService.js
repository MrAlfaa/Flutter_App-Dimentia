const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { predictClinicalWithWorker } = require('./clinicalWorkerClient');
const { predictMriWithWorker } = require('./mriWorkerClient');
const {
  mapMriClassToRisk,
  mapClinicalProbabilityToRisk,
  loadClinicalThresholds,
} = require('../utils/risk');

const MRI_CLASS_LABELS = {
  0: 'Non-Demented',
  1: 'Very Mild',
  2: 'Mild',
  3: 'Moderate',
};

const CLINICAL_FEATURE_ORDER = [
  'Age',
  'BMI',
  'EducationLevel',
  'MMSE',
  'FunctionalAssessment',
  'MemoryComplaints',
  'Forgetfulness',
];

function hashToRange(value, max) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % max;
}

function fallbackMriPrediction(imagePath) {
  const fileName = path.basename(imagePath);
  const classId = hashToRange(fileName, 4);
  const confidence = 0.7 + hashToRange(fileName, 30) / 100;
  return {
    classId,
    classLabel: MRI_CLASS_LABELS[classId],
    confidence: Number(Math.min(confidence, 0.98).toFixed(2)),
    mappedRisk: mapMriClassToRisk(classId),
    predictionSource: 'fallback',
  };
}

function fallbackClinicalPrediction(features) {
  const mmsePenalty = (30 - Number(features.mmse || 30)) / 30;
  const functionalPenalty = (10 - Number(features.functionalAssessment || 10)) / 10;
  const symptoms = [features.memoryComplaints, features.forgetfulness]
    .map((v) => Number(v || 0))
    .reduce((acc, current) => acc + current, 0);

  const base = Number(features.age || 60) / 120 + Number(features.bmi || 20) / 80;
  const score = base * 0.15 + mmsePenalty * 0.4 + functionalPenalty * 0.3 + symptoms * 0.075;
  const probability = Number(Math.max(0.01, Math.min(0.99, score)).toFixed(3));

  return {
    probability,
    mappedRisk: mapClinicalProbabilityToRisk(probability),
    predictionSource: 'fallback',
  };
}

function normalizeClinicalPayload(features) {
  return {
    Age: Number(features.age),
    BMI: Number(features.bmi),
    EducationLevel: Number(features.educationLevel),
    MMSE: Number(features.mmse),
    FunctionalAssessment: Number(features.functionalAssessment),
    MemoryComplaints: Number(features.memoryComplaints),
    Forgetfulness: Number(features.forgetfulness),
  };
}

let clinicalMetrics = null;

function validateFeatureOrder(order) {
  if (!Array.isArray(order)) return false;
  if (order.length !== CLINICAL_FEATURE_ORDER.length) return false;
  return CLINICAL_FEATURE_ORDER.every((name, index) => order[index] === name);
}

function validateClinicalMetrics(metrics) {
  if (!metrics || typeof metrics !== 'object') return false;
  if (!metrics.split || typeof metrics.split !== 'string') return false;
  if (!metrics.validation || typeof metrics.validation !== 'object') return false;
  if (!metrics.test_threshold_0_5 || typeof metrics.test_threshold_0_5 !== 'object') return false;
  return true;
}

function loadClinicalModelMetadata() {
  try {
    const raw = fs.readFileSync(env.clinicalMetricsPath, 'utf8');
    const parsed = JSON.parse(raw);

    if (!validateClinicalMetrics(parsed)) {
      throw new Error('Metrics file is missing required keys.');
    }

    clinicalMetrics = parsed;
  } catch (error) {
    clinicalMetrics = null;
    console.warn(`[predictor] Could not load clinical metrics (${env.clinicalMetricsPath}): ${error.message}`);
  }

  try {
    const featurePath = path.resolve(path.dirname(env.clinicalMetricsPath), 'clinical_features.json');
    if (fs.existsSync(featurePath)) {
      const rawFeature = fs.readFileSync(featurePath, 'utf8');
      const featureDoc = JSON.parse(rawFeature);
      const featureOrder = featureDoc?.feature_order;
      if (!validateFeatureOrder(featureOrder)) {
        console.warn(
          `[predictor] clinical_features.json order does not match expected app contract: ${CLINICAL_FEATURE_ORDER.join(
            ','
          )}`
        );
      }
    }
  } catch (error) {
    console.warn(`[predictor] Could not validate clinical feature order: ${error.message}`);
  }

  try {
    // Trigger threshold parsing once at startup to log clear warnings early.
    loadClinicalThresholds();
  } catch (_error) {
    // Threshold loader already handles warnings and fallback defaults.
  }
}

function getClinicalModelReportSummary() {
  if (!clinicalMetrics) return null;

  const test = clinicalMetrics.test_threshold_0_5 || {};
  const validation = clinicalMetrics.validation || {};

  return {
    split: clinicalMetrics.split || 'unknown',
    seed: clinicalMetrics.seed ?? null,
    testAccuracy: test.accuracy ?? null,
    testF1: test.f1 ?? null,
    testRocAuc: test.roc_auc ?? null,
    validationRocAuc: validation.roc_auc ?? null,
    validationBestF1Threshold: validation.best_f1_threshold ?? null,
  };
}

loadClinicalModelMetadata();

async function predictMri(imagePath) {
  try {
    const output = await predictMriWithWorker(imagePath);
    const classId = Number(output.classId);
    const confidence = Number(output.confidence);

    if (!Number.isInteger(classId) || !Number.isFinite(confidence)) {
      throw new Error('MRI inference output missing classId/confidence');
    }

    return {
      classId,
      classLabel: output.classLabel || MRI_CLASS_LABELS[classId] || 'Unknown',
      confidence: Number(Math.max(0, Math.min(1, confidence)).toFixed(6)),
      mappedRisk: output.mappedRisk || mapMriClassToRisk(classId),
      predictionSource: 'model',
    };
  } catch (error) {
    console.warn(`[predictor] MRI inference failed. Using fallback. Reason: ${error.message}`);
    return fallbackMriPrediction(imagePath);
  }
}

async function predictClinical(features) {
  try {
    const payload = normalizeClinicalPayload(features);
    const output = await predictClinicalWithWorker(payload);
    const probability = Number(output.probability);

    if (!Number.isFinite(probability)) {
      throw new Error('Clinical inference output missing probability');
    }

    const bounded = Number(Math.max(0, Math.min(1, probability)).toFixed(6));

    return {
      probability: bounded,
      mappedRisk: output.mappedRisk || mapClinicalProbabilityToRisk(bounded),
      predictionSource: 'model',
      featureOrder: Array.isArray(output.featureOrder) ? output.featureOrder : CLINICAL_FEATURE_ORDER,
    };
  } catch (error) {
    console.warn(`[predictor] Clinical inference failed. Using fallback. Reason: ${error.message}`);
    return fallbackClinicalPrediction(features);
  }
}

module.exports = {
  predictMri,
  predictClinical,
  getClinicalModelReportSummary,
};
