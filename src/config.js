require('dotenv').config();

const env = process.env;
const isProd = env.NODE_ENV === 'production';

const config = {
  isProd,
  port: Number(env.PORT) || 3000,
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/zenad',
  jwtSecret: env.JWT_SECRET || '',
  encKey: env.ENC_KEY || '',
  // Ad words: Claude when ANTHROPIC_API_KEY is set (AI_PROVIDER=builtin forces the built-in engine).
  // If Claude fails, the built-in engine writes the ads instead, so campaigns never get stuck.
  aiProvider: (env.AI_PROVIDER || 'auto').toLowerCase(),
  anthropicKey: (env.ANTHROPIC_API_KEY || '').trim(),
  aiModel: env.AI_MODEL || 'claude-sonnet-5-5',
  // Ad preview images: Grok (xAI) when XAI_API_KEY is set.
  xaiKey: (env.XAI_API_KEY || env.GROK_API_KEY || '').trim(),
  xaiImageModel: env.XAI_IMAGE_MODEL || 'grok-imagine-image-2.0',
};

function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be set (16+ characters). See .env.example');
  }
  if (!/^[0-9a-fA-F]{64}$/.test(config.encKey)) {
    throw new Error('ENC_KEY must be 64 hex characters (32 bytes). See .env.example');
  }
}

module.exports = { config, assertConfig };
