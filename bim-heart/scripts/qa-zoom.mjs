// 验证: 拉远到 maxDistance 附近, 看天球是否被 far 裁剪成"黑球"
import { chromium } from 'playwright';

const out = process.env.OUT || 'qa-far-zoom.png';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(process.env.URL || 'http://localhost:5173/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(5000);

// 鼠标滚轮拉远 (OrbitControls 会 clamp 到 maxDistance=160)
await page.mouse.move(720, 405);
for (let i = 0; i < 30; i++) {
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(40);
}
await page.waitForTimeout(2500);

await page.screenshot({ path: out });
console.log('=== ERRORS (' + errors.length + ') ===');
errors.forEach((e) => console.log(e));
console.log('=== SAVED ===', out);
await browser.close();
