import { waitForGameReady, withGameBrowser } from './browser-helper.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--');
const mode = args.find((a) => !a.startsWith('--')) || 'fps';
const secondsArg = args.find((a) => a.startsWith('--seconds='));
const durationSeconds = secondsArg ? Number(secondsArg.split('=')[1]) : 30;

async function benchLoad() {
  const session = await withGameBrowser({ port: 4184 });
  const { page, url } = session;
  try {
    const start = performance.now();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page, 25000);
    const elapsedMs = performance.now() - start;

    const stats = await page.evaluate(() => window.__GAME__.getRenderStats());
    console.log(JSON.stringify({ mode: 'load', loadTimeMs: Math.round(elapsedMs), ...stats }));

    if (elapsedMs >= 5000) {
      console.error(`[bench:load] FAIL: Load time ${Math.round(elapsedMs)}ms >= 5000ms`);
      process.exitCode = 1;
    } else {
      console.log(`[bench:load] PASS: First playable frame in ${Math.round(elapsedMs)}ms (< 5000ms)`);
    }
  } finally {
    await session.close();
  }
}

async function benchFps() {
  const session = await withGameBrowser({ port: 4185 });
  const { page, url } = session;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.evaluate(() => {
      window.__GAME__.setRenderDistance(8);
    });
    // Give workers time to stream render distance 8 chunks
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);

    await page.keyboard.down('KeyW');
    const result = await page.evaluate(async (secs) => {
      const frameTimes = [];
      let drawCallSum = 0;
      let maxDrawCalls = 0;
      let samples = 0;
      const start = performance.now();
      let last = start;
      const end = start + secs * 1000;

      while (performance.now() < end) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        const dt = now - last;
        last = now;
        if (dt > 0) frameTimes.push(dt);
        const s = window.__GAME__.getRenderStats();
        drawCallSum += s.drawCalls;
        if (s.drawCalls > maxDrawCalls) maxDrawCalls = s.drawCalls;
        samples++;
      }

      const totalSec = (performance.now() - start) / 1000;
      const avgFps = frameTimes.length / Math.max(0.001, totalSec);
      const sorted = [...frameTimes].sort((a, b) => b - a);
      const p01Dt = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.01))] || 16.7;
      const stats = window.__GAME__.getRenderStats();
      return {
        mode: 'fps',
        seconds: secs,
        avgFps: Number(avgFps.toFixed(1)),
        p01Fps: Number((1000 / p01Dt).toFixed(1)),
        avgDrawCalls: Math.round(drawCallSum / Math.max(1, samples)),
        maxDrawCalls,
        chunksLoaded: stats.chunksLoaded,
        triangles: stats.triangles,
      };
    }, durationSeconds);
    await page.keyboard.up('KeyW');

    console.log(JSON.stringify(result));
    const passed = result.avgFps >= 60 && result.maxDrawCalls < 300;
    if (!passed) {
      console.error(
        `[bench:fps] FAIL: avgFps=${result.avgFps} (need >= 60), maxDrawCalls=${result.maxDrawCalls} (need < 300)`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        `[bench:fps] PASS: avgFps=${result.avgFps}, maxDrawCalls=${result.maxDrawCalls}`,
      );
    }
  } finally {
    await session.close();
  }
}

const run = mode === 'load' ? benchLoad : benchFps;
run().catch((err) => {
  console.error(`[bench] ERROR: ${err.message}`);
  process.exit(1);
});
