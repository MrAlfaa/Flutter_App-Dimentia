const mongoose = require('mongoose');
const env = require('./env');

async function connectDb() {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI is required. Set it in .env');
  }

  await mongoose.connect(env.mongoUri);
}

async function disconnectDb() {
  await mongoose.disconnect();
}

module.exports = {
  connectDb,
  disconnectDb,
};
