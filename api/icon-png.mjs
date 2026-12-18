// Gera os PNGs do ícone da Central (ondinhas dourada+creme sobre navy)
// em tempo de requisição — o snapshot de publicação só aceita texto,
// então nenhum PNG vai pro repo. Tamanhos: 32, 180, 192, 512.
import { deflateSync } from 'node:zlib';

const NAVY = [0x17, 0x32, 0x4f];
const GOLD = [0xc9, 0xa8, 0x6a];
const CREAM = [0xf6, 0xf1, 0xe7];
const cache = new Map();

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// Cobertura (0..1) de um ponto em coordenadas 64x64, com antialias simples.
function coverage(x, y) {
  // retângulo arredondado rx=14
  const r = 14;
  const dx = Math.max(r - x, x - (64 - r), 0);
  const dy = Math.max(r - y, y - (64 - r), 0);
  const dCorner = Math.hypot(dx, dy);
  let a = Math.min(1, Math.max(0, r - dCorner + 0.5));
  if (x < 0 || x > 64 || y < 0 || y > 64) a = 0;
  let rgb = NAVY;
  for (const [cy, color] of [[25.6, GOLD], [38.4, CREAM]]) {
    if (x >= 12.8 && x <= 51.2) {
      const wy = cy + 3.5 * Math.sin(((x - 12.8) / 38.4) * 2 * Math.PI);
      const d = Math.abs(y - wy);
      const t = Math.min(1, Math.max(0, 2.7 - d + 0.5));
      if (t > 0) rgb = rgb.map((v, i) => Math.round(v + (color[i] - v) * t));
    }
  }
  return [...rgb, Math.round(255 * a)];
}

function png(size) {
  if (cache.has(size)) return cache.get(size);
  const raw = Buffer.alloc(size * (1 + size * 4));
  let o = 0;
  for (let j = 0; j < size; j++) {
    raw[o++] = 0; // filtro none
    for (let i = 0; i < size; i++) {
      const [r, g, b, a] = coverage(((i + 0.5) / size) * 64, ((j + 0.5) / size) * 64);
      raw[o++] = r; raw[o++] = g; raw[o++] = b; raw[o++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const out = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  cache.set(size, out);
  return out;
}

export default function handler(req, res) {
  const size = [32, 180, 192, 512].includes(Number(req.query?.size))
    ? Number(req.query.size)
    : 192;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(png(size));
}
