const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function resolveFsPath(rawValue, fallbackValue) {
  if (!rawValue || !rawValue.trim()) {
    return path.resolve(process.cwd(), fallbackValue);
  }
  return path.resolve(process.cwd(), rawValue.trim());
}

module.exports = {
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  pythonBin: process.env.PYTHON_BIN || 'python',
  mriTflitePath: resolveFsPath(process.env.MRI_TFLITE_PATH, '../MRI_Data_set/mri_mobilenetv2_fp16.tflite'),
  clinicalJoblibPath: resolveFsPath(process.env.CLINICAL_JOBLIB_PATH, '../Clinical Model/clinical_xgb_model.joblib'),
  clinicalThresholdsPath: resolveFsPath(process.env.CLINICAL_THRESHOLDS_PATH, '../Clinical Model/clinical_thresholds.json'),
  clinicalMetricsPath: resolveFsPath(process.env.CLINICAL_METRICS_PATH, '../Clinical Model/clinical_model_metrics.json'),
  clinicalWorkerHost: process.env.CLINICAL_WORKER_HOST || '127.0.0.1',
  clinicalWorkerPort: Number(process.env.CLINICAL_WORKER_PORT || 8051),
  clinicalWorkerBootTimeoutMs: Number(process.env.CLINICAL_WORKER_BOOT_TIMEOUT_MS || 180000),
  clinicalWorkerRequestTimeoutMs: Number(process.env.CLINICAL_WORKER_REQUEST_TIMEOUT_MS || 10000),
  mriWorkerHost: process.env.MRI_WORKER_HOST || '127.0.0.1',
  mriWorkerPort: Number(process.env.MRI_WORKER_PORT || 8052),
  mriWorkerBootTimeoutMs: Number(process.env.MRI_WORKER_BOOT_TIMEOUT_MS || 180000),
  mriWorkerRequestTimeoutMs: Number(process.env.MRI_WORKER_REQUEST_TIMEOUT_MS || 10000),
  inferenceTimeoutMs: Number(process.env.INFERENCE_TIMEOUT_MS || 25000),
  pairKeyTtlMinutes: Number(process.env.PAIR_KEY_TTL_MINUTES || 10),
  distanceDayThresholdMeters: Number(process.env.DISTANCE_DAY_THRESHOLD_METERS || 1000),
  distanceNightThresholdMeters: Number(process.env.DISTANCE_NIGHT_THRESHOLD_METERS || 500),
  distanceDayStartHour: Number(process.env.DISTANCE_DAY_START_HOUR || 6),
  distanceNightStartHour: Number(process.env.DISTANCE_NIGHT_START_HOUR || 22),
  distanceAlertCooldownMinutes: Number(process.env.DISTANCE_ALERT_COOLDOWN_MINUTES || 15),
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'https://api.ollama.com/v1',
  ollamaApiKey: process.env.OLLAMA_API_KEY || '',
  ollamaModel: process.env.OLLAMA_MODEL || 'gpt-oss-120b',
  riskMriWeight: Number(process.env.RISK_MRI_WEIGHT || 0.6),
  riskClinicalWeight: Number(process.env.RISK_CLINICAL_WEIGHT || 0.4),
  heartbeatStaleMinutes: Number(process.env.HEARTBEAT_STALE_MINUTES || 10),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
};
