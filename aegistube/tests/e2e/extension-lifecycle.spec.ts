import { test, expect, chromium, BrowserContext } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const pathToExtension = resolve(__dirname, '../../dist');

test.describe('AegisTube Extension E2E Suite', () => {
  let context: BrowserContext;

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [
        `--disable-extensions-except=${pathToExtension}`,
        `--load-extension=${pathToExtension}`
      ]
    });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test('loads unpacked extension and exposes service worker', async () => {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
    expect(serviceWorker).toBeTruthy();
    expect(serviceWorker.url()).toContain('background.js');
  });

  test('renders options dashboard successfully', async () => {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker');
    }

    const extensionId = serviceWorker.url().split('/')[2];
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);

    await expect(page.locator('h1')).toHaveText('AegisTube Control Studio');
    await expect(page.locator('text=Telemetry')).toBeVisible();
    await expect(page.locator('text=SponsorBlock')).toBeVisible();
    await page.close();
  });
});