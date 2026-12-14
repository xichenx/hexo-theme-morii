'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const net = require('node:net');
const dns = require('node:dns/promises');
const { createHash, randomUUID } = require('node:crypto');

const blocked = new net.BlockList();
for (const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
  '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [ip, bits] = subnet.split('/');
  blocked.addSubnet(ip, Number(bits));
}
const publicIP = ip => net.isIPv4(ip) && !blocked.check(ip);
const limit = 5 * 1024 * 1024;
async function download(url, signal, redirects = 0) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port || redirects > 3 ||
      (url.hostname.startsWith('[') || (net.isIP(url.hostname) && !publicIP(url.hostname)))) throw Error('Unsupported cover URL');
  // Pin the validated address for this connection. Recheck every redirect.
  const res = await new Promise((resolve, reject) => {
    https.get(url, {
      signal, agent: false, family: 4,
      lookup(host, options, done) {
        dns.lookup(host, { family: 4 }).then(({ address }) => {
          if (publicIP(address)) done(null, address, 4);
          else done(Error('Non-public cover host'));
        }, done);
      }
    }, resolve).on('error', reject);
  });
  if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
    res.destroy();
    return download(new URL(res.headers.location, url), signal, redirects + 1);
  }
  try {
    if (res.statusCode !== 200 || Number(res.headers['content-length']) > limit ||
        !/^image\/(jpeg|png|webp|avif|gif)(;|$)/i.test(res.headers['content-type'])) throw Error('Unsupported response');
    const chunks = [];
    let size = 0;
    for await (const chunk of res) {
      size += chunk.length;
      if (size > limit) throw Error('Oversize cover');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } finally { res.destroy(); }
}

const hex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
// Give colored pixels more influence than blank margins on diagrams.
async function sampleTone(image) {
  const pixels = await image.resize(96, 96, { fit: 'inside' }).toColourspace('srgb').ensureAlpha().raw().toBuffer();
  const sum = [0,0,0];
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
    const chroma = Math.max(r,g,b) - Math.min(r,g,b);
    const weight = pixels[i+3] * (1 + chroma / 14);
    total += weight;
    for (let c = 0; c < 3; c++) sum[c] += pixels[i+c] * weight;
  }
  return hex(sum.map(v => v / (total || 1)));
}

async function remoteTone(src, sharp, directory, deadline, fetchImage = download) {
  if (!URL.canParse(src)) return;
  const url = new URL(src);
  url.hash = '';
  const file = path.join(directory, createHash('sha256').update('v2:' + url.href).digest('hex') + '.json');
  let previous;
  try {
    const cached = JSON.parse(await fs.readFile(file, 'utf8'));
    if (/^#[0-9a-f]{6}$/.test(cached.color)) previous = cached.color;
    if ((previous || cached.color === null) && cached.expires > Date.now()) return previous;
  } catch { /* Empty or invalid cache. */ }
  const budget = Math.min(10000, deadline - Date.now());
  if (budget <= 0) return previous;
  let color;
  try {
    const bytes = await fetchImage(url, AbortSignal.timeout(budget));
    const image = sharp(bytes, { limitInputPixels: 40000000 });
    const meta = await image.metadata();
    if (!['jpeg','png','webp','heif','gif'].includes(meta.format)) throw Error('Unsupported image');
    color = await sampleTone(image);
  } catch { /* Retain the last good tone during outages. */ }
  const entry = { color: color || previous || null, expires: Date.now() + (color ? 30 * 86400000 : 900000) };
  try {
    await fs.mkdir(directory, { recursive: true });
    const tmp = file + '.' + randomUUID();
    await fs.writeFile(tmp, JSON.stringify(entry));
    await fs.rename(tmp, file);
  } catch { /* A read-only build can still use the computed color. */ }
  return color || previous;
}

function palette(light, dark) {
  const rgb = value => value.slice(1).match(/../g).map(part => parseInt(part, 16));
  const [r,g,b] = rgb(light);
  const brightness = (299*r + 587*g + 114*b) / 1000;
  // Keep pastel covers bright, lift crushed shadows and separate midtones from the text.
  const useInk = brightness >= 145;
  const shift = useInk ? Math.max(0, 185 - brightness) : Math.min(36, 105 - brightness);
  return {
    light: hex([r,g,b].map(v => v + shift)),
    dark: hex(rgb(dark).map(v => v * .36 + 16)),
    useInk
  };
}
module.exports = { sampleTone, remoteTone, palette, publicIP, download };
