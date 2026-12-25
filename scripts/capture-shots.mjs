import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { waitForGameReady, withGameBrowser } from './browser-helper.mjs';

const shotsDir = path.resolve('shots');

async function captureAll() {
  await mkdir(shotsDir, { recursive: true });
  const session = await withGameBrowser({ port: 4186, width: 1280, height: 720 });
  const { page, url } = session;

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.waitForTimeout(1800);

    // 1. Default spawn view (exact player view on fresh load)
    const spawnPath = path.join(shotsDir, 'spawn.png');
    await page.screenshot({ path: spawnPath });
    console.log(`Saved ${spawnPath}`);

    // 2. Plaza & bell frame view
    await page.evaluate(() => {
      window.__GAME__.teleport(0.5, 15.1, 7.2, 0.05, -0.05);
    });
    await page.waitForTimeout(700);
    const plazaPath = path.join(shotsDir, 'plaza.png');
    await page.screenshot({ path: plazaPath });
    console.log(`Saved ${plazaPath}`);

    // 3. Stream bridge looking north toward the cliff waterfall
    await page.evaluate(() => {
      window.__GAME__.teleport(14.5, 15.1, 2.0, 0.25, 0.02);
    });
    await page.waitForTimeout(700);
    const streamPath = path.join(shotsDir, 'stream.png');
    await page.screenshot({ path: streamPath });
    console.log(`Saved ${streamPath}`);
  } finally {
    await session.close();
  }
}

captureAll().catch((err) => {
  console.error(`[shots] FAIL: ${err.message}`);
  process.exit(1);
});
