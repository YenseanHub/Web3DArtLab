// 窄屏 UI QA: 390x844 视口, 检查提示/按钮/信息层不重叠
import { chromium } from 'playwright';

const url = process.env.URL || 'http://127.0.0.1:5183/';
const out = process.env.OUT || 'qa-mobile.png';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(9000);

const boxes = await page.evaluate(() => {
  const get = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  return { hint: get('#hint'), views: get('#views'), info: get('#info') };
});
await page.screenshot({ path: out });
console.log('=== BOXES ===', JSON.stringify(boxes));
console.log('=== ERRORS (' + errors.length + ') ===');
errors.forEach((e) => console.log(e));
await browser.close();
