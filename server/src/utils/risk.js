const env = require('../config/env');
const fs = require('fs');

const MRI_RISK_MAP = {
  0: 'low',
  1: 'medium',
  2: 'high',
  3: 'critical',
};

const DEFAULT_CLINICAL_THRESHOLDS = {
  lowMax: 0.3,
  mediumMax: 0.7,
};

let cachedThresholds = null;

function parseThresholdsFromRuleText(ruleText) {
  if (typeof ruleText !== 'string') return null;

  const lowMatch = ruleText.match(/<\s*([0-9]*\.?[0-9]+)/);
  if (!lowMatch) return null;
  return Number(lowMatch[1]);
}

function loadClinicalThresholds() {
  if (cachedThresholds) {
    return cachedThresholds;
  }

  try {
    const raw = fs.readFileSync(env.clinicalThresholdsPath, 'utf8');
    const parsed = JSON.parse(raw);
    const riskMapping = parsed?.risk_mapping || {};

    const lowMax = parseThresholdsFromRuleText(riskMapping.low);
    const mediumMatch = typeof riskMapping.medium === 'string'
      ? riskMapping.medium.match(/<=\s*([0-9]*\.?[0-9]+)/)
      : null;
    const mediumMax = mediumMatch ? Number(mediumMatch[1]) : null;

    if (Number.isFinite(lowMax) && Number.isFinite(mediumMax) && lowMax < mediumMax) {
      cachedThresholds = {
        lowMax,
        mediumMax,
      };
      return cachedThresholds;
    }
  } catch (error) {
    console.warn(`[risk] Could not load clinical thresholds (${env.clinicalThresholdsPath}): ${error.message}`);
  }

  cachedThresholds = { ...DEFAULT_CLINICAL_THRESHOLDS };
  return cachedThresholds;
}

function mapMriClassToRisk(classId) {
  return MRI_RISK_MAP[classId] || 'unknown';
}

function mapClinicalProbabilityToRisk(probability) {
  const { lowMax, mediumMax } = loadClinicalThresholds();
  if (probability < lowMax) return 'low';
  if (probability <= mediumMax) return 'medium';
  return 'high';
}

function riskToScore(level) {
  if (level === 'low') return 1;
  if (level === 'medium') return 2;
  if (level === 'high') return 3;
  if (level === 'critical') return 4;
  return 0;
}

function scoreToRisk(score) {
  if (score >= 3.5) return 'critical';
  if (score >= 2.5) return 'high';
  if (score >= 1.5) return 'medium';
  return 'low';
}

function computeHybridRisk({ mriClass, clinicalProbability }) {
  const mriRisk = mapMriClassToRisk(mriClass);
  const clinicalRisk = mapClinicalProbabilityToRisk(clinicalProbability);

  const mriScore = riskToScore(mriRisk);
  const clinicalScore = riskToScore(clinicalRisk);

  const weightedScore =
    mriScore * env.riskMriWeight + clinicalScore * env.riskClinicalWeight;

  return {
    mriRisk,
    clinicalRisk,
    hybridRisk: scoreToRisk(weightedScore),
    weightedScore,
  };
}

module.exports = {
  mapMriClassToRisk,
  mapClinicalProbabilityToRisk,
  computeHybridRisk,
  loadClinicalThresholds,
};
