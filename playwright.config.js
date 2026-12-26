import {defineConfig} from '@playwright/test';
const port = 3112, url = 'http://localhost:' + port;
// E2E_CHANNEL: msedge (Windows default), chrome, or "bundled" after "npx playwright install chromium".
const channel = process.env.E2E_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome');
export default defineConfig({testDir: 'tests/e2e', testMatch: '*.spec.js', workers: 1, timeout: 90000, expect: {timeout: 10000}, reporter: [['list']], use: {baseURL: url, headless: true, ...(channel === 'bundled' ? {} : {channel}), acceptDownloads: true, actionTimeout: 10000},
  webServer: {command: 'node scripts/demo.js', url: url + '/api/health', reuseExistingServer: false, timeout: 30000, env: {PORT: String(port), CORS_ORIGIN: url, PUBLIC_URL: url, RATE_LIMIT: '5000', REDIS_URL: ''}}});
