// 内外双机位 QA: 外部镜面 -> 点击相机切换 -> 内部写照, 各截一张并收集报错
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const url = process.env.URL || 'http://localhost:5173/';
const waitMs = Number(process.env.WAIT || 8000);

const CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  join(homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];
const executablePath = process.env.CHROME || CANDIDATES.find((p) => existsSync(p));

const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-gpu-sandbox', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console.error] ' + m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));

await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(waitMs);
await page.screenshot({ path: process.env.OUT_OUT || 'qa-view-exterior.png' });

await page.click('#cam-switch');
await page.waitForTimeout(3500);
await page.screenshot({ path: process.env.OUT_IN || 'qa-view-interior.png' });

// 按钮返回外部, 验证往返切换
await page.click('#cam-switch');
await page.waitForTimeout(2500);
// 无头静置时 rAF 暂停: 用一次截图强制出帧, 让返回过渡完成
await page.screenshot({ path: process.env.OUT_OUT || 'qa-view-exterior.png' });
const clickView = await page.evaluate(() => window.__mirrorView || null);

const state = await page.evaluate(() => ({
  diag: window.__diag || null,
  view: window.__mirrorView || null,
  figures: window.__mirrorFigures ?? null,
  hint: document.getElementById('hint')?.textContent || null,
}));
state.roundtripView = clickView;
console.log('=== STATE ===');
console.log(JSON.stringify(state, null, 2));
console.log('=== ERRORS (' + errors.length + ') ===');
errors.forEach((e) => console.log(e));
await browser.close();
