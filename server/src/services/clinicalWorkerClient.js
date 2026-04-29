const axios = require('axios');
const path = require('path');
const { spawn } = require('child_process');
const env = require('../config/env');

const workerScriptPath = path.resolve(process.cwd(), 'ml/clinical_worker.py');
const workerBaseUrl = `http://${env.clinicalWorkerHost}:${env.clinicalWorkerPort}`;

let workerProcess = null;
let startingPromise = null;
let forceRestartOnNextEnsure = false;

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkHealth() {
  try {
    const response = await axios.get(`${workerBaseUrl}/health`, {
      timeout: Math.min(env.clinicalWorkerRequestTimeoutMs, 3000),
    });

    const data = response.data || {};
    return {
      ok: response.status === 200 && data.ready === true,
      data,
    };
  } catch (_error) {
    return { ok: false, data: null };
  }
}

function cleanupWorkerProcess() {
  if (workerProcess) {
    workerProcess.removeAllListeners();
  }
  workerProcess = null;
}

function startWorkerProcess() {
  const args = [
    workerScriptPath,
    '--host',
    env.clinicalWorkerHost,
    '--port',
    String(env.clinicalWorkerPort),
    '--model',
    env.clinicalJoblibPath,
    '--thresholds',
    env.clinicalThresholdsPath,
    '--metrics',
    env.clinicalMetricsPath,
  ];

  workerProcess = spawn(env.pythonBin, args, {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  workerProcess.stdout.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) {
      console.log(text);
    }
  });

  workerProcess.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) {
      console.warn(`[clinical-worker] ${text}`);
    }
  });

  workerProcess.on('exit', (code, signal) => {
    console.warn(`[clinical-worker] exited (code=${code}, signal=${signal})`);
    forceRestartOnNextEnsure = true;
    cleanupWorkerProcess();
  });

  workerProcess.on('error', (error) => {
    console.warn(`[clinical-worker] failed to start: ${error.message}`);
    forceRestartOnNextEnsure = true;
    cleanupWorkerProcess();
  });
}

async function waitUntilHealthy() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < env.clinicalWorkerBootTimeoutMs) {
    const health = await checkHealth();
    if (health.ok) {
      return health.data;
    }
    await sleep(1000);
  }
  throw new Error(`Clinical worker boot timeout after ${env.clinicalWorkerBootTimeoutMs}ms`);
}

async function ensureClinicalWorkerStarted() {
  const existing = await checkHealth();
  if (existing.ok && !forceRestartOnNextEnsure) {
    return existing.data;
  }

  if (startingPromise) {
    return startingPromise;
  }

  startingPromise = (async () => {
    try {
      if (!existing.ok || forceRestartOnNextEnsure) {
        if (workerProcess && !workerProcess.killed) {
          try {
            workerProcess.kill();
          } catch (_error) {
            // no-op
          }
        }
        cleanupWorkerProcess();
        forceRestartOnNextEnsure = false;
        startWorkerProcess();
      }

      const health = await waitUntilHealthy();
      return health;
    } finally {
      startingPromise = null;
    }
  })();

  return startingPromise;
}

async function predictClinicalWithWorker(payload) {
  await ensureClinicalWorkerStarted();

  const response = await axios.post(`${workerBaseUrl}/predict`, payload, {
    timeout: env.clinicalWorkerRequestTimeoutMs,
    headers: { 'Content-Type': 'application/json' },
  });

  return response.data;
}

async function getClinicalWorkerMetrics() {
  await ensureClinicalWorkerStarted();
  const response = await axios.get(`${workerBaseUrl}/metrics`, {
    timeout: env.clinicalWorkerRequestTimeoutMs,
  });
  return response.data;
}

async function warmupClinicalWorker() {
  try {
    await ensureClinicalWorkerStarted();
    console.log('[clinical-worker] warmup complete');
  } catch (error) {
    console.warn(`[clinical-worker] warmup failed: ${error.message}`);
  }
}

function stopClinicalWorker() {
  if (workerProcess && !workerProcess.killed) {
    try {
      workerProcess.kill();
    } catch (_error) {
      // ignore shutdown errors
    }
  }
  cleanupWorkerProcess();
}

module.exports = {
  ensureClinicalWorkerStarted,
  predictClinicalWithWorker,
  getClinicalWorkerMetrics,
  warmupClinicalWorker,
  stopClinicalWorker,
};