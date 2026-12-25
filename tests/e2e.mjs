import { waitForGameReady, withGameBrowser } from '../scripts/browser-helper.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--');
const target = args[0] || 'all';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

async function testMovement() {
  const session = await withGameBrowser({ port: 4181 });
  const { page, url } = session;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.waitForTimeout(600);

    // Clear open lane to the west-south? Test from spawn forward (clear lane? note bell frame is at z=2.5!)
    // Place player on the clear open main road south of the village facing south (-Z is 0, +Z is PI)
    await page.evaluate(() => {
      window.__GAME__.teleport(0.5, 15.1, 10.5, Math.PI, -0.1);
    });
    await page.waitForTimeout(200);

    await page.mouse.click(640, 360);
    await page.waitForTimeout(150);

    const start = await page.evaluate(() => window.__GAME__.getPlayerState());
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(2000);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(150);
    const afterMove = await page.evaluate(() => window.__GAME__.getPlayerState());

    const dist = Math.hypot(afterMove.x - start.x, afterMove.z - start.z);
    console.log(`[movement] Free roam displacement: ${dist.toFixed(2)} blocks (start=${start.x.toFixed(2)},${start.z.toFixed(2)} end=${afterMove.x.toFixed(2)},${afterMove.z.toFixed(2)})`);
    assert(dist >= 8.0, `Expected forward movement >= 8 blocks in 2s, got ${dist.toFixed(2)}`);

    // Wall collision test: stand just outside house_west east wall (house_west spans x=-20..-12, z=-2..4, door is at z=1)
    // Solid wall block is at x=-12, z=0 -> east face is at x=-11.0. Stand at x=-10.3 facing -X (yaw = +PI/2).
    await page.evaluate(() => {
      window.__GAME__.teleport(-10.3, 15.1, 0.2, Math.PI / 2, 0);
    });
    await page.waitForTimeout(200);

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(100);
    const afterWall = await page.evaluate(() => window.__GAME__.getPlayerState());

    console.log(`[movement] Wall collision test x=${afterWall.x.toFixed(2)} (must stay > -11.2)`);
    assert(
      afterWall.x > -11.2,
      `Player clipped through house_west wall! Expected x > -11.2, got ${afterWall.x.toFixed(2)}`,
    );
    console.log('[movement] PASS');
  } finally {
    await session.close();
  }
}

async function testConsole() {
  const session = await withGameBrowser({ port: 4182 });
  const { page, url } = session;
  const errors = [];
  const warnings = [];

  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error') errors.push(msg.text());
    else if (type === 'warning') warnings.push(msg.text());
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.waitForTimeout(10000);

    console.log(`[console] Errors: ${errors.length}, Warnings: ${warnings.length}`);
    if (errors.length > 0) console.log('[console] Error details:\n' + errors.join('\n'));
    if (warnings.length > 0) console.log('[console] Warning details:\n' + warnings.join('\n'));

    assert(errors.length === 0, `Expected 0 console errors, got ${errors.length}`);
    assert(warnings.length === 0, `Expected 0 console warnings, got ${warnings.length}`);
    console.log('[console] PASS');
  } finally {
    await session.close();
  }
}

async function testPause() {
  const session = await withGameBrowser({ port: 4183 });
  const { page, url } = session;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.waitForTimeout(600);

    // Click canvas to lock pointer / start play
    await page.mouse.click(640, 360);
    await page.waitForTimeout(250);

    // Press Esc to pause (works whether pointer lock succeeded in headless or via unlocked Esc handler)
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    const overlay = page.locator('.pause-overlay');
    const isVisible = await overlay.isVisible();
    const text = (await overlay.textContent()) || '';
    console.log(`[pause] Overlay visible=${isVisible}, text="${text.trim()}"`);
    assert(isVisible, 'Expected .pause-overlay to be visible after pressing Esc');
    assert(text.includes('Paused'), `Expected pause overlay to mention "Paused", got "${text}"`);

    await overlay.click();
    await page.waitForTimeout(250);
    const stillVisible = await overlay.isVisible();
    console.log(`[pause] After click overlay visible=${stillVisible}`);
    assert(!stillVisible, 'Expected .pause-overlay to hide after clicking to resume');
    console.log('[pause] PASS');
  } finally {
    await session.close();
  }
}

const suites = {
  movement: testMovement,
  console: testConsole,
  pause: testPause,
};

async function main() {
  const toRun = target === 'all' ? Object.keys(suites) : [target];
  for (const name of toRun) {
    if (!suites[name]) {
      console.error(`Unknown test suite "${name}". Use: movement | console | pause | all`);
      process.exit(1);
    }
    await suites[name]();
  }
}

main().catch((err) => {
  console.error(`[e2e] FAIL: ${err.message}`);
  process.exit(1);
});
