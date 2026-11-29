import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    hookTimeout: 180_000,
    testTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/cabledesk_test?replicaSet=rs0',
      JWT_SECRET: 'test-jwt-secret-string-at-least-32-chars-for-testing',
      ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      LOG_LEVEL: 'fatal',
    },
  },
});
