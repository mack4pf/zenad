const mongoose = require('mongoose');
const { config } = require('../src/config');
const { buildApp } = require('../server');

let connected = null;

async function connectMongo() {
  if (mongoose.connection.readyState === 1) return;
  if (!connected) {
    connected = mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 })
      .then(() => { connected = null; })
      .catch((error) => {
        connected = null;
        throw error;
      });
  }
  await connected;
}

const app = buildApp();

module.exports = async (request, response) => {
  try {
    await connectMongo();
  } catch (error) {
    console.error('[zenad vercel] MongoDB connection failed:', error.message);
    response.status(503).json({ error: 'The Zenad database is temporarily unavailable.' });
    return;
  }
  app(request, response);
};
