import { defineConfig } from '@playwright/test';

const port = Number(process.env.SAHA_TEST_PORT || 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Geçersiz SAHA_TEST_PORT');
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/browser',
  timeout: 60000,
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 960, height: 600 },
    headless: true,
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30000,
  },
});
