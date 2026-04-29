const axios = require('axios');
const path = require('path');
const { spawn } = require('child_process');
const env = require('../config/env');

const workerScriptPath = path.resolve(process.cwd(), 'ml/mri_worker.py');
const workerBaseUrl = `http://${env.mriWorkerHost}:${env.mriWorkerPort}`;

let workerProcess = null;
let startingPromise = null;
let forceRestartOnNextEnsure = false;

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkHealth() {
  try {
    const response = await axios.get(`${workerBaseUrl}/health`, {
      timeout: Math.min(env.mriWorkerRequestTimeoutMs, 3000),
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
    env.mriWorkerHost,
    '--port',
    String(env.mriWorkerPort),
    '--model',
    env.mriTflitePath,
  ];

  workerProcess = spawn(env.pythonBin, args, {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  workerProcess.stdout.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) console.log(text);
  });

  workerProcess.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) console.warn(`[mri-worker] ${text}`);
  });

  workerProcess.on('exit', (code, signal) => {
    console.warn(`[mri-worker] exited (code=${code}, signal=${signal})`);
    forceRestartOnNextEnsure = true;
    cleanupWorkerProcess();
  });

  workerProcess.on('error', (error) => {
    console.warn(`[mri-worker] failed to start: ${error.message}`);
    forceRestartOnNextEnsure = true;
    cleanupWorkerProcess();
  });
}

async function waitUntilHealthy() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < env.mriWorkerBootTimeoutMs) {
    const health = await checkHealth();
    if (health.ok) return health.data;
    await sleep(1000);
  }
  throw new Error(`MRI worker boot timeout after ${env.mriWorkerBootTimeoutMs}ms`);
}

async function ensureMriWorkerStarted() {
  const existing = await checkHealth();
  if (existing.ok && !forceRestartOnNextEnsure) return existing.data;

  if (startingPromise) return startingPromise;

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

async function predictMriWithWorker(imagePath) {
  await ensureMriWorkerStarted();
  try {
    const response = await axios.post(
      `${workerBaseUrl}/predict`,
      { imagePath },
      {
        timeout: env.mriWorkerRequestTimeoutMs,
        headers: { 'Content-Type': 'application/json' },
      }
    );
    return response.data;
  } catch (_firstError) {
    forceRestartOnNextEnsure = true;
    await ensureMriWorkerStarted();
    const retry = await axios.post(
      `${workerBaseUrl}/predict`,
      { imagePath },
      {
        timeout: env.mriWorkerRequestTimeoutMs,
        headers: { 'Content-Type': 'application/json' },
      }
    );
    return retry.data;
  }
}

async function warmupMriWorker() {
  try {
    await ensureMriWorkerStarted();
    console.log('[mri-worker] warmup complete');
  } catch (error) {
    console.warn(`[mri-worker] warmup failed: ${error.message}`);
  }
}

function stopMriWorker() {
  if (workerProcess && !workerProcess.killed) {
    try {
      workerProcess.kill();
    } catch (_error) {
      // ignore
    }
  }
  cleanupWorkerProcess();
}

module.exports = {
  ensureMriWorkerStarted,
  predictMriWithWorker,
  warmupMriWorker,
  stopMriWorker,
};
