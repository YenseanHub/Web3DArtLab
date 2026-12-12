// 多机位视觉 QA: 默认机位 + 三个预设机位, 采样心跳/帧率/错误
import { chromium } from 'playwright';

const url = process.env.URL || 'http://127.0.0.1:5183/';
const prefix = process.env.PREFIX || 'qa-v';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(9000);
await page.screenshot({ path: `${prefix}-default.png` });

// 心跳采样 3s + 质量探针
const beat = await page.evaluate(() => new Promise((resolve) => {
  const vals = [];
  const id = setInterval(() => {
    vals.push(window.__beatValue ?? -1);
    if (vals.length >= 12) { clearInterval(id); resolve(vals); }
  }, 250);
}));
const quality = await page.evaluate(() => window.__quality || null);

for (const view of ['heart', 'horizon', 'wide']) {
  await page.click(`#view-${view}`);
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `${prefix}-${view}.png` });
}

// 生物光: 心脏机位点击心脏触发 pulse
await page.click('#view-heart');
await page.waitForTimeout(2500);
await page.mouse.click(720, 340);
await page.waitForTimeout(1300);
await page.screenshot({ path: `${prefix}-bio.png` });

// 倒影记忆: 强制进入泄露窗口
await page.click('#view-horizon');
await page.waitForTimeout(2500);
await page.evaluate(() => window.__qa.memory());
await page.waitForTimeout(2500);
await page.screenshot({ path: `${prefix}-memory.png` });

// 声音开关
await page.click('#sound');
await page.waitForTimeout(800);
const audioOn = await page.evaluate(() => window.__qa.audio.enabled);
await page.click('#sound');
const audioOff = await page.evaluate(() => window.__qa.audio.enabled);

console.log('=== BEAT ===', JSON.stringify(beat));
console.log('=== QUALITY ===', JSON.stringify(quality));
console.log('=== AUDIO ===', JSON.stringify({ audioOn, audioOff }));
console.log('=== ERRORS (' + errors.length + ') ===');
errors.forEach((e) => console.log(e));
await browser.close();
