// The home page's WhatsApp QR codes, public/wa-qr.svg and public/wa-qr-<lang>.svg: round dots, rounded corner
// squares and the Pariti mark in the middle (error correction H covers it). Each opens /wa?l=<lang>.
// Run: npm i --no-save qrcode && node scripts/wa-qr.mjs de fr ...   (no arguments: the English code)
import QR from "qrcode";
import fs from "node:fs";

const ink = "#17372e", lime = "#c6ee5a";

function svg(url) {
  const q = QR.create(url, { errorCorrectionLevel: "H" });
  const n = q.modules.size, m = 2, S = n + 2 * m, c = n / 2, hole = 3.1;
  const inEye = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7);
  let dots = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (q.modules.get(y, x) && !inEye(x, y) && Math.hypot(x + 0.5 - c, y + 0.5 - c) >= hole + 0.6)
        dots += `<circle cx="${x + m + 0.5}" cy="${y + m + 0.5}" r="0.5"/>`;
  const eye = (a, b) => {
    const X = a + m, Y = b + m;
    return `<path fill-rule="evenodd" d="M${X + 2} ${Y}h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM${X + 2} ${Y + 1}a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1z"/><rect x="${X + 2}" y="${Y + 2}" width="3" height="3" rx="0.9"/>`;
  };
  const C = c + m, r = hole - 0.3, w = r * 0.9, h = r * 0.2;
  const logo = `<circle cx="${C}" cy="${C}" r="${r}" fill="${ink}"/><g fill="${lime}"><rect x="${C - w / 2}" y="${C - h * 1.9}" width="${w}" height="${h}" rx="${h / 2}"/><rect x="${C - w / 2}" y="${C + h * 0.9}" width="${w}" height="${h}" rx="${h / 2}"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}"><rect width="${S}" height="${S}" rx="2.5" fill="#fff"/><g fill="${ink}">${dots}${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}</g>${logo}</svg>`;
}

const langs = process.argv.slice(2);
if (!langs.length) fs.writeFileSync("public/wa-qr.svg", svg("https://pariti.co/wa"));
for (const l of langs) fs.writeFileSync(`public/wa-qr-${l}.svg`, svg(`https://pariti.co/wa?l=${l}`));
