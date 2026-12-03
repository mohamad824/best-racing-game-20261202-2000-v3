// screens.js — the menu screens: garage with eight stat-barred karts and
// paint swatches, the six-circuit select with corner counts and lengths,
// race results with photo-finish calls, and championship standings.
import { KARTS, DRIVERS, PAINTS } from './karts.js';
import { formatTime } from './tracks.js';

const $ = (id) => document.getElementById(id);
const STAT_LABELS = [['speed', 'SPEED'], ['accel', 'ACCEL'], ['handling', 'GRIP'], ['drift', 'DRIFT']];

export function showScreen(id) {
  for (const el of document.querySelectorAll('.screen')) el.classList.remove('on');
  if (id) $(id).classList.add('on');
}

function statBars(kart) {
  return STAT_LABELS.map(([key, label]) =>
    `<div class="statrow"><span>${label}</span><div class="statbar"><div class="statfill" style="width:${kart.stats[key] * 10}%"></div></div></div>`,
  ).join('');
}

// Small track-outline drawing shared by circuit chips and track cards.
export function drawOutline(canvas, frames) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of frames) {
    minX = Math.min(minX, f.pos.x); maxX = Math.max(maxX, f.pos.x);
    minZ = Math.min(minZ, f.pos.z); maxZ = Math.max(maxZ, f.pos.z);
  }
  const scale = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxZ - minZ));
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  frames.forEach((f, i) => {
    if (i % 5 !== 0) return;
    const x = 8 + (f.pos.x - minX) * scale;
    const y = 8 + (f.pos.z - minZ) * scale;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  const s0 = frames[0].pos;
  ctx.fillStyle = '#7bf1a8';
  ctx.beginPath();
  ctx.arc(8 + (s0.x - minX) * scale, 8 + (s0.z - minZ) * scale, 5, 0, Math.PI * 2);
  ctx.fill();
}

// Garage: one card per kart with its home driver, stat bars and paints.
export function buildGarage(state, trackMetas, onChange) {
  const grid = $('kartgrid');
  grid.innerHTML = '';
  KARTS.forEach((kart, i) => {
    const card = document.createElement('div');
    card.className = `kartcard panel${i === state.kartIndex ? ' sel' : ''}`;
    const home = DRIVERS[i % DRIVERS.length];
    card.innerHTML = `
      <h4>${kart.name}</h4>
      <div class="driver">home driver: ${home.name} the ${home.species}</div>
      ${statBars(kart)}
      <div class="swatches"><span>PAINT</span></div>`;
    const sw = card.querySelector('.swatches');
    PAINTS.slice(0, 6).forEach((paint) => {
      const dot = document.createElement('div');
      dot.className = `swatch${i === state.kartIndex && paint === state.paint ? ' sel' : ''}`;
      dot.style.background = `#${paint.toString(16).padStart(6, '0')}`;
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        state.kartIndex = i;
        state.paint = paint;
        buildGarage(state, trackMetas, onChange);
        onChange();
      });
      sw.appendChild(dot);
    });
    card.addEventListener('click', () => {
      state.kartIndex = i;
      state.paint = kart.color;
      buildGarage(state, trackMetas, onChange);
      onChange();
    });
    grid.appendChild(card);
  });
  const strip = $('circuitstrip');
  strip.innerHTML = '';
  trackMetas.forEach((meta) => {
    const chip = document.createElement('div');
    chip.className = 'circuitchip panel';
    chip.innerHTML = `<h5>${meta.track.name}</h5><canvas width="240" height="124"></canvas>
      <p>${meta.corners} corners · ${(meta.length / 1000).toFixed(2)} km · ${meta.track.laps} laps</p>`;
    strip.appendChild(chip);
    drawOutline(chip.querySelector('canvas'), meta.frames);
  });
}

export function buildTrackSelect(state, trackMetas, onChange) {
  const grid = $('trackgrid');
  grid.innerHTML = '';
  trackMetas.forEach((meta, i) => {
    const card = document.createElement('div');
    card.className = `trackcard panel${i === state.trackIndex ? ' sel' : ''}`;
    const tags = meta.track.tags.map((t) => `<span class="tag">${t}</span>`).join('');
    card.innerHTML = `
      <h4>${meta.track.name}</h4>
      <canvas width="560" height="220"></canvas>
      <p>${meta.track.tagline}</p>
      <p>${tags}</p>
      <p><b>${meta.corners} corners</b> · ${(meta.length / 1000).toFixed(2)} km · ${meta.track.laps} laps · 16 racers</p>`;
    card.addEventListener('click', () => {
      state.trackIndex = i;
      buildTrackSelect(state, trackMetas, onChange);
      onChange();
    });
    grid.appendChild(card);
    drawOutline(card.querySelector('canvas'), meta.frames);
  });
}

// Results table. A gap under 0.15 s between neighbours is called a photo
// finish, exactly the kind of close call the crowd argues about.
export function fillResults(rows, cupMode) {
  const table = $('resulttable');
  let photo = false;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].time !== null && rows[i - 1].time !== null && rows[i].time - rows[i - 1].time < 0.15) photo = true;
  }
  const head = `<tr><th>POS</th><th>DRIVER</th><th>KART</th><th>TIME / GAP</th><th>BEST LAP</th>${cupMode ? '<th>PTS</th>' : ''}</tr>`;
  const body = rows.map((r) => {
    const timeCell = r.position === 1 ? formatTime(r.time) : `+${r.gap.toFixed(1)}`;
    return `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.position}</td><td>${r.name}</td><td>${r.kart}</td><td>${timeCell}</td><td>${formatTime(r.bestLap)}</td>${cupMode ? `<td>${r.points}</td>` : ''}</tr>`;
  }).join('');
  table.innerHTML = head + body;
  const winner = rows[0];
  $('podiumlabel').textContent = photo
    ? `PHOTO FINISH! ${winner.name.toUpperCase()} WINS`
    : `${winner.name.toUpperCase()} WINS`;
  return photo;
}

export function fillStandings(standings, raceNumber, totalRaces, champion) {
  $('standingsub').textContent = champion
    ? `${standings[0].name.toUpperCase()} IS CHAMPION · final standings after ${totalRaces} races`
    : `After race ${raceNumber} of ${totalRaces} · points 25-18-15-12-10-8-6-4-2-1`;
  const head = '<tr><th>POS</th><th>DRIVER</th><th>WINS</th><th>POINTS</th></tr>';
  const body = standings.map((s, i) =>
    `<tr class="${s.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td>${s.name}</td><td>${s.wins}</td><td>${s.points}</td></tr>`,
  ).join('');
  $('standingtable').innerHTML = head + body;
  $('btnStandingsNext').textContent = champion ? 'BACK TO TITLE' : 'NEXT RACE';
}
