// extra features: trend chart, weather advisor, cost calculator, map
const el = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-IN');

// 4. trend chart from the weekly log
let trend = null;
function drawTrend() {
  if (typeof Chart === 'undefined') return;
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('canopyLog') || '[]'); } catch (e) {}
  if (trend) trend.destroy();
  trend = new Chart(el('trend'), {
    type: 'line',
    data: {
      labels: rows.map(r => r.date + (r.label ? ' ' + r.label : '')),
      datasets: [
        { label: 'Canopy cover %', data: rows.map(r => +r.cover), borderColor: '#8fcf6b' },
        { label: 'Green %', data: rows.map(r => +r.green), borderColor: '#4aa3df' },
        { label: 'Yellowing %', data: rows.map(r => +r.yellow), borderColor: '#ff9f43' }
      ]
    },
    options: { scales: { y: { min: 0, max: 100 } }, plugins: { legend: { labels: { color: '#f2f5ee' } } } }
  });
}
['saveBtn', 'clearBtn'].forEach(id => el(id).addEventListener('click', () => setTimeout(drawTrend, 0)));
drawTrend();

// 5. weather and irrigation advisor
function kc(das) {            // FAO-56 style stages for cucumber
  if (das < 0) return 0;
  if (das < 20) return 0.6;
  if (das < 50) return 0.6 + (das - 20) / 30 * 0.4;
  if (das < 90) return 1.0;
  return 0.75;
}
el('wet').oninput = () => el('wetVal').textContent = (el('wet').value / 100).toFixed(2);
el('wxBtn').onclick = async () => {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + el('lat').value + '&longitude=' + el('lon').value +
    '&daily=et0_fao_evapotranspiration,precipitation_sum,temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean' +
    '&timezone=Asia%2FKolkata&forecast_days=7';
  el('wx').innerHTML = '<tr><td>Loading...</td></tr>';
  try {
    const d = (await (await fetch(url)).json()).daily;
    const area = +el('area').value, wet = el('wet').value / 100, sow = new Date(el('sow').value);
    let html = '<tr><th>Date</th><th>Tmax/Tmin</th><th>Humidity</th><th>Rain mm</th><th>ET0 mm</th><th>Kc</th><th>Water L</th></tr>';
    let humidDays = 0;
    d.time.forEach((t, i) => {
      const das = Math.round((new Date(t) - sow) / 86400000);
      const k = kc(das), rain = d.precipitation_sum[i], et0 = d.et0_fao_evapotranspiration[i];
      const useful = rain > 5 ? rain * 0.8 : 0;
      const litres = k ? Math.max(0, et0 * k - useful) * area * wet : null;
      const hum = d.relative_humidity_2m_mean ? d.relative_humidity_2m_mean[i] : null;
      if (hum !== null && hum >= 80) humidDays++;
      html += `<tr><td>${t.slice(5)}</td><td>${Math.round(d.temperature_2m_max[i])}/${Math.round(d.temperature_2m_min[i])}</td>
        <td>${hum === null ? '-' : Math.round(hum) + '%'}</td><td>${rain}</td><td>${et0}</td>
        <td>${k ? k.toFixed(2) : '-'}</td><td>${litres === null ? 'before sowing' : fmt(litres)}</td></tr>`;
    });
    el('wx').innerHTML = html;
    el('risk').textContent = humidDays >= 2
      ? 'Humid days ahead: scout leaves for downy and powdery mildew (rough rule: 2 or more days at 80% humidity or above).'
      : 'No long humid spell forecast.';
  } catch (e) {
    el('wx').innerHTML = '<tr><td>Could not load weather. Check your internet connection.</td></tr>';
  }
};

// 6. cost, profit and BC ratio
function calc() {
  const cost = [...document.querySelectorAll('.cost')].reduce((s, i) => s + (+i.value || 0), 0);
  const ret = el('ckg').value * el('cpr').value + el('gkg').value * el('gpr').value + (+el('oth').value || 0);
  el('tc').textContent = 'Rs ' + fmt(cost);
  el('gr').textContent = 'Rs ' + fmt(ret);
  el('np').textContent = 'Rs ' + fmt(ret - cost);
  el('bc').textContent = cost ? (ret / cost).toFixed(2) : '-';
}
document.querySelectorAll('.cost, #ckg, #cpr, #gkg, #gpr, #oth').forEach(i => i.oninput = calc);
calc();

// 7. plot location map
if (typeof L !== 'undefined') {
  let pos = [12.97, 79.14];
  try { pos = JSON.parse(localStorage.getItem('plotPos')) || pos; } catch (e) {}
  const map = L.map('map').setView(pos, 15);
  const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics and the GIS User Community' }).addTo(map);
  const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' });
  L.control.layers({ 'Satellite': satellite, 'Street': street }).addTo(map);
  const marker = L.marker(pos).addTo(map);
  map.on('click', e => {
    marker.setLatLng(e.latlng);
    try { localStorage.setItem('plotPos', JSON.stringify([e.latlng.lat, e.latlng.lng])); } catch (x) {}
  });
  el('locBtn').onclick = () => {
    if (!navigator.geolocation) { alert('This browser cannot give your location.'); return; }
    navigator.geolocation.getCurrentPosition(p => {
      const ll = [p.coords.latitude, p.coords.longitude];
      marker.setLatLng(ll);
      map.setView(ll, 18);
      el('lat').value = ll[0].toFixed(4);
      el('lon').value = ll[1].toFixed(4);
      try { localStorage.setItem('plotPos', JSON.stringify(ll)); } catch (x) {}
    }, () => alert('Could not get your location. Allow location permission and open the https link.'),
    { enableHighAccuracy: true, timeout: 15000 });
  };
}
