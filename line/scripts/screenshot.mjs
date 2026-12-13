import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const url = process.env.URL || 'http://localhost:5173/';
const out = process.env.OUT || 'qa-shot.png';
const waitMs = Number(process.env.WAIT || 8000);

// 自动探测浏览器: 系统 Chrome -> 用户级 Chrome -> Edge -> Playwright 自带 Chromium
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
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
  ],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('[console.error] ' + msg.text());
});
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));

await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(waitMs);

// 可选: 截图前点击画面某点 (验收构件选中 / 关系面板), CLICK="x,y"
if (process.env.CLICK) {
  const [cx, cy] = process.env.CLICK.split(',').map(Number);
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(1400);
}

// 可选: 截图前滚轮推近/拉远 (验收材质细节), WHEEL=负值推近
if (process.env.WHEEL) {
  await page.mouse.move(720, 405);
  await page.mouse.wheel(0, Number(process.env.WHEEL));
  await page.waitForTimeout(1600);
}

// 采集运行状态
const diag = await page.evaluate(() => {
  const canvas = document.querySelector('canvas');
  let webgl = 'no canvas';
  if (canvas) {
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    webgl = gl ? 'WebGL OK: ' + gl.getParameter(gl.VERSION) : 'no WebGL context';
  }
  return {
    canvas: !!canvas,
    size: canvas ? `${canvas.width}x${canvas.height}` : 'n/a',
    webgl,
    loadingGone: !document.getElementById('loading'),
    diag: window.__diag || null,
  };
});

// 采样心跳: 连续读取 morph influence 两次
const beatSample = await page.evaluate(async () => {
  const canvas = document.querySelector('canvas');
  const read = () => window.__diag ? null : null;
  return new Promise((resolve) => {
    const vals = [];
    let n = 0;
    const id = setInterval(() => {
      // 从渲染循环暴露的 beat 读取 (若未暴露则用 morph 值)
      vals.push(window.__pulse ?? window.__beatValue ?? -1);
      if (++n >= 6) { clearInterval(id); resolve(vals); }
    }, 180);
  });
});

await page.screenshot({ path: out });
console.log('=== BEAT SAMPLES ===');
console.log(JSON.stringify(beatSample));
console.log('=== DIAG ===');
console.log(JSON.stringify(diag, null, 2));
console.log('=== ERRORS (' + errors.length + ') ===');
errors.forEach((e) => console.log(e));
console.log('=== SAVED ===', out);

await browser.close();
