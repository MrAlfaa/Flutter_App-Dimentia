const http = require('http');
const { Server } = require('socket.io');
const env = require('./config/env');
const { connectDb } = require('./config/database');
const { createApp } = require('./app');
const { setIo } = require('./config/socket');
const { startHeartbeatMonitor } = require('./jobs/heartbeatMonitor');
const { warmupClinicalWorker, stopClinicalWorker } = require('./services/clinicalWorkerClient');
const { warmupMriWorker, stopMriWorker } = require('./services/mriWorkerClient');

async function bootstrap() {
  await connectDb();
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: { origin: '*' },
  });
  setIo(io);

  io.on('connection', (socket) => {
    const { userId, role } = socket.handshake.query;
    if (userId && role) {
      socket.join(`${role}:${userId}`);
    }

    socket.on('join-patient-room', (patientId) => {
      socket.join(`patient:${patientId}`);
    });
  });

  startHeartbeatMonitor();
  warmupClinicalWorker();
  warmupMriWorker();

  server.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`API running at http://localhost:${env.port}`);
  });

  process.on('SIGINT', () => {
    stopMriWorker();
    stopClinicalWorker();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    stopMriWorker();
    stopClinicalWorker();
    process.exit(0);
  });
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start server:', error);
  process.exit(1);
});
