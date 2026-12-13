import fs from 'fs';
import zlib from 'zlib';

// 最小 PNG 解码器 (只处理 8bit RGB/RGBA, 非隔行) —— 用于诊断截图色带
function decodePNG(path) {
  const buf = fs.readFileSync(path);
  let off = 8, w = 0, h = 0, colorType = 0, bitDepth = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('only 8bit');
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!bpp) throw new Error('only RGB/RGBA');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = (x >= bpp && y > 0) ? out[(y - 1) * stride + x - bpp] : 0;
      let v = raw[p++];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      out[y * stride + x] = v & 0xff;
    }
  }
  return { w, h, bpp, data: out };
}

const img = decodePNG(process.argv[2]);
const { w, h, bpp, data } = img;
const colX = Math.floor(w * (Number(process.argv[3]) || 0.5));
console.log(`image ${w}x${h}, sampling column x=${colX}`);
// 采样整列, 每 4 行一次, 输出 RGB 与相邻行亮度差
let prevL = null;
for (let y = 0; y < h; y += 4) {
  const i = y * w * bpp + colX * bpp;
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const L = (r * 0.299 + g * 0.587 + b * 0.114);
  const d = prevL === null ? 0 : L - prevL;
  console.log(`y=${String(y).padStart(4)}  rgb=${r},${g},${b}  L=${L.toFixed(1)}  dL=${d.toFixed(1)}`);
  prevL = L;
}
