// Cucumber Canopy Monitor - reads a field photo and measures canopy colour
const $ = id => document.getElementById(id);
// optional cloud backup to a Google Sheet. Leave SCRIPT_URL empty to keep everything on the phone only.
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzSJYPxvJJh8mBaGEUCnkt0T-fZyTcpmoL2xl2oG_M7LA4fgnB05swZQdE1vTI2wFuoIg/exec';
const SECRET_KEY = 'Sathish@laya';

let image = null;
let latest = null;

// convert one pixel from RGB to hue (degrees), saturation, value
function toHSV(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

function analyse() {
  if (!image) return;
  const cropTop = +$('top').value, cropBot = +$('bot').value, thr = +$('thr').value / 100;
  $('topVal').textContent = cropTop;
  $('botVal').textContent = cropBot;
  $('thrVal').textContent = thr.toFixed(2);

  const scale = Math.min(1, 800 / Math.max(image.width, image.height));
  const fullH = Math.round(image.height * scale);
  const w = Math.round(image.width * scale);
  const y0 = Math.round(fullH * cropTop / 100);
  const h = Math.round(fullH * (100 - cropBot) / 100) - y0;
  if (h < 20) return;

  const cv = $('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, y0 / scale, image.width, h / scale, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;

  let plant = 0, green = 0, yellow = 0, shadow = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], s = r + g + b + 1e-6;
    const exg = (2 * g - r - b) / s;           // excess green index
    if (exg <= thr) continue;
    plant++;
    const [hue, sat, val] = toHSV(r, g, b);
    if (sat > 0.15 && val > 0.15) {
      if (hue < 65) {                           // yellowing
        yellow++;
        d[i] = d[i] * .4 + 153; d[i + 1] = d[i + 1] * .4 + 72; d[i + 2] *= .4;
      } else {                                  // healthy green
        green++;
        d[i] *= .5; d[i + 1] = d[i + 1] * .5 + 100; d[i + 2] *= .5;
      }
    } else {                                    // shadow or washed out
      shadow++;
      d[i] = d[i] * .5 + 40; d[i + 1] = d[i + 1] * .5 + 40; d[i + 2] = d[i + 2] * .5 + 128;
    }
  }
  ctx.putImageData(img, 0, 0);
  $('result').hidden = false;

  const scored = green + yellow;
  if (scored < 500) {
    $('msg').textContent = 'Not enough plant pixels found. Reduce cropping or retake the photo.';
    $('msg').className = 'warn';
    latest = null;
    return;
  }
  latest = {
    cover: plant / (w * h) * 100,
    green: green / scored * 100,
    yellow: yellow / scored * 100,
    shadow: shadow / Math.max(plant, 1) * 100
  };
  $('cover').textContent = latest.cover.toFixed(1) + '%';
  $('green').textContent = latest.green.toFixed(1) + '%';
  $('yellow').textContent = latest.yellow.toFixed(1) + '%';
  $('shadow').textContent = latest.shadow.toFixed(1) + '%';

  const y = latest.yellow;
  if (y > 30)      { $('msg').textContent = 'High yellowing. Check water, nutrients, pests and disease.'; $('msg').className = 'bad'; }
  else if (y > 15) { $('msg').textContent = 'Some yellowing. Scout the orange patches.'; $('msg').className = 'warn'; }
  else             { $('msg').textContent = 'Little yellowing detected.'; $('msg').className = 'good'; }
}

$('pickBtn').onclick = () => $('photo').click();
$('photo').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    image = await new Promise((ok, fail) => {
      const im = new Image();
      im.onload = () => { im.width = im.naturalWidth; im.height = im.naturalHeight; ok(im); };
      im.onerror = fail;
      im.src = URL.createObjectURL(file);
    });
  }
  analyse();
};
['top', 'bot', 'thr'].forEach(id => $(id).oninput = analyse);

// weekly log, kept in the browser
function getLog() {
  try { return JSON.parse(localStorage.getItem('canopyLog') || '[]'); } catch (e) { return []; }
}
function setLog(rows) {
  try { localStorage.setItem('canopyLog', JSON.stringify(rows)); } catch (e) { alert('Could not save in this browser. Use Download CSV.'); }
}
function showLog() {
  const rows = getLog();
  $('table').innerHTML = '<tr><th>Date</th><th>Label</th><th>Cover</th><th>Green</th><th>Yellow</th></tr>' +
    rows.map(r => `<tr><td>${r.date}</td><td>${r.label.replace(/</g, '&lt;')}</td><td>${r.cover}</td><td>${r.green}</td><td>${r.yellow}</td></tr>`).join('');
}
$('saveBtn').onclick = () => {
  if (!latest) return;
  const rows = getLog();
  const row = { date: new Date().toISOString().slice(0, 10), label: $('label').value,
    cover: latest.cover.toFixed(1), green: latest.green.toFixed(1), yellow: latest.yellow.toFixed(1) };
  rows.push(row);
  setLog(rows);
  showLog();
  if (SCRIPT_URL) {
    fetch(SCRIPT_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: SECRET_KEY, ...row }) }).catch(() => {});
  }
};
$('csvBtn').onclick = () => {
  const text = 'date,label,cover_pct,green_pct,yellow_pct\n' +
    getLog().map(r => [r.date, '"' + r.label.replace(/"/g, '""') + '"', r.cover, r.green, r.yellow].join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = 'canopy_log.csv';
  a.click();
};
let sure = false;
$('clearBtn').onclick = () => {
  if (!sure) { sure = true; $('clearBtn').textContent = 'Tap again to confirm'; return; }
  setLog([]); showLog(); sure = false; $('clearBtn').textContent = 'Clear log';
};
showLog();
