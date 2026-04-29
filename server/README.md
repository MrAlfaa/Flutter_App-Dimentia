# Server (Local Dev)

## 1) Setup
1. Copy `.env.example` to `.env` and fill values.
   - Include `GOOGLE_MAPS_API_KEY` for Android map rendering in `mobile_app`.
   - Configure model paths:
     - `MRI_TFLITE_PATH`
     - `CLINICAL_JOBLIB_PATH`
     - `CLINICAL_THRESHOLDS_PATH`
     - `CLINICAL_METRICS_PATH`
     - Worker settings:
       - `CLINICAL_WORKER_HOST`
       - `CLINICAL_WORKER_PORT`
       - `CLINICAL_WORKER_BOOT_TIMEOUT_MS`
       - `CLINICAL_WORKER_REQUEST_TIMEOUT_MS`
     - `MRI_WORKER_HOST`
     - `MRI_WORKER_PORT`
     - `MRI_WORKER_BOOT_TIMEOUT_MS`
      - `MRI_WORKER_REQUEST_TIMEOUT_MS`
      - Pairing + distance safety:
        - `PAIR_KEY_TTL_MINUTES`
        - `DISTANCE_DAY_THRESHOLD_METERS`
        - `DISTANCE_NIGHT_THRESHOLD_METERS`
        - `DISTANCE_DAY_START_HOUR`
        - `DISTANCE_NIGHT_START_HOUR`
        - `DISTANCE_ALERT_COOLDOWN_MINUTES`
     - Optional: `PYTHON_BIN`, `INFERENCE_TIMEOUT_MS` (MRI script timeout)
2. Install dependencies:
   - `npm install`
3. Install Python dependencies for inference:
   - `pip install tensorflow pillow numpy joblib xgboost`

## 2) Run
- Dev mode: `npm run dev`
- Production-style local: `npm start`

## 3) Key Notes
- Local files:
  - MRI uploads: `storage/mri/`
  - Reports: `storage/reports/`
- Health endpoint: `GET /health`
- API base: `/api`
