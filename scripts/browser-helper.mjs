import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

const DEFAULT_PORT = 4179;
const VITE_BIN = path.resolve('node_modules', 'vite', 'bin', 'vite.js');

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function stopServer(proc) {
  if (!proc || proc.exitCode !== null) return;
  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      try {
        proc.unref();
      } catch {}
      done();
    }, 1000);

    proc.once('exit', done);
    proc.once('close', done);
    try {
      proc.kill('SIGTERM');
    } catch {
      done();
    }
  });
}

export async function withGameBrowser(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const url = `http://127.0.0.1:${port}/`;

  const server = spawn(
    process.execPath,
    [VITE_BIN, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    },
  );

  let serverStderr = '';
  server.stderr?.on('data', (chunk) => {
    serverStderr += chunk.toString();
  });

  let browser;
  try {
    await waitForServer(url);
    browser = await chromium.launch({
      headless: true,
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: options.width ?? 1280, height: options.height ?? 720 },
    });
    const page = await context.newPage();

    const close = async () => {
      try {
        await context.close();
      } catch {}
      try {
        await browser?.close();
      } catch {}
      await stopServer(server);
    };

    return { url, page, browser, context, close };
  } catch (err) {
    try {
      await browser?.close();
    } catch {}
    await stopServer(server);
    if (serverStderr) {
      err.message += `\nVite stderr:\n${serverStderr}`;
    }
    throw err;
  }
}

export async function waitForGameReady(page, timeoutMs = 25000) {
  await page.waitForFunction(
    () => Boolean(window.__GAME__ && window.__GAME__.isReady()),
    null,
    { timeout: timeoutMs },
  );
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}
