// hud.js — everything the player reads while racing: the 16-racer position
// tower with gaps, lap and split readouts, speedometer, drift meter, item
// roulette, slipstream flag and the live minimap.
import { formatTime } from './tracks.js';
import { ITEMS } from './items.js';
import { driftTierFor } from './race.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.root = $('hud');
    this.towerRows = $('towerrows');
    this.lapline = $('lapline');
    this.racetime = $('racetime');
    this.laptimes = $('laptimes');
    this.split = $('split');
    this.posbig = $('posbig');
    this.speednum = $('speednum');
    this.speedfill = $('speedfill');
    this.driftfill = $('driftfill');
    this.itemname = $('itemname');
    this.itemhint = $('itemhint');
    this.draft = $('draft');
    this.banner = $('banner');
    this.subbanner = $('subbanner');
    this.tracktag = $('tracktag');
    this.mapCanvas = $('minimapcanvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.bannerTimer = 0;
    this.splitTimer = 0;
    this.towerTimer = 0;
    this.rouletteTick = 0;
  }

  show(trackName) {
    this.root.style.display = 'block';
    this.tracktag.textContent = trackName.toUpperCase();
  }

  hide() {
    this.root.style.display = 'none';
  }

  setBanner(text, sub = '', seconds = 2.2) {
    this.banner.textContent = text;
    this.subbanner.textContent = sub;
    this.bannerTimer = seconds;
  }

  prepareMinimap(frames) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const f of frames) {
      minX = Math.min(minX, f.pos.x); maxX = Math.max(maxX, f.pos.x);
      minZ = Math.min(minZ, f.pos.z); maxZ = Math.max(maxZ, f.pos.z);
    }
    const pad = 14;
    this.mapScale = Math.min((380 - pad * 2) / (maxX - minX), (300 - pad * 2) / (maxZ - minZ));
    this.mapMinX = minX; this.mapMinZ = minZ; this.mapPad = pad;
    this.mapOutline = frames.filter((_, i) => i % 6 === 0).map((f) => this.mapPoint(f.pos.x, f.pos.z));
  }

  mapPoint(x, z) {
    return [this.mapPad + (x - this.mapMinX) * this.mapScale, this.mapPad + (z - this.mapMinZ) * this.mapScale];
  }

  drawMinimap(race, worldPositions) {
    const ctx = this.mapCtx;
    ctx.clearRect(0, 0, 380, 300);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.mapOutline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(20,40,60,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const r of race.racers) {
      const p = worldPositions.get(r);
      if (!p) continue;
      const [x, y] = this.mapPoint(p.x, p.z);
      ctx.beginPath();
      ctx.arc(x, y, r.isPlayer ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = r.isPlayer ? '#ffd166' : '#9fd8ef';
      ctx.fill();
      if (r.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }

  updateTower(race) {
    let html = '';
    for (const r of race.order) {
      const gap = r.position === 1 ? 'LEADER' : `+${race.gapSeconds(r).toFixed(1)}`;
      html += `<div class="trow${r.isPlayer ? ' me' : ''}"><span>${r.position}. ${r.driver.name}</span><span class="gap">${gap}</span></div>`;
    }
    this.towerRows.innerHTML = html;
  }

  update(race, dt, worldPositions) {
    const p = race.player;
    this.towerTimer -= dt;
    if (this.towerTimer <= 0) {
      this.updateTower(race);
      this.towerTimer = 0.25;
    }
    this.lapline.textContent = `LAP ${Math.min(p.lap, race.laps)}/${race.laps}`;
    this.racetime.textContent = formatTime(race.time);
    const cur = p.lapStart === null ? null : race.time - p.lapStart;
    this.laptimes.textContent = `LAP ${formatTime(cur)} · BEST ${formatTime(p.bestLap)}`;
    if (this.splitTimer > 0) {
      this.splitTimer -= dt;
      if (this.splitTimer <= 0) this.split.textContent = '';
    }
    this.posbig.innerHTML = `P${p.position}<small>/16</small>`;
    const kmh = Math.round(p.speed * 4.2);
    this.speednum.innerHTML = `${kmh}<small> km/h</small>`;
    this.speedfill.style.width = `${Math.min(100, (p.speed / 52) * 100)}%`;
    const tier = driftTierFor(p.driftCharge);
    this.driftfill.style.width = `${Math.min(100, (p.driftCharge / 2.2) * 100)}%`;
    this.driftfill.style.background = ['#4cc9f0', '#4cc9f0', '#ffb703', '#c77dff'][tier];
    this.driftfill.parentElement.previousSibling.textContent = tier > 0 ? `DRIFT BOOST x${tier} — RELEASE!` : 'DRIFT BOOST';
    // Item slot with roulette spin.
    if (p.roulette > 0) {
      this.rouletteTick += dt * 14;
      const ids = Object.keys(ITEMS);
      const shown = ITEMS[ids[Math.floor(this.rouletteTick) % ids.length]];
      this.itemname.textContent = shown.name;
      this.itemname.style.color = shown.color;
      this.itemhint.textContent = 'rolling…';
    } else if (p.item) {
      const item = ITEMS[p.item];
      this.itemname.textContent = item.name;
      this.itemname.style.color = item.color;
      this.itemhint.textContent = item.hint;
    } else if (p.shield) {
      this.itemname.textContent = 'SHIELD UP';
      this.itemname.style.color = '#4cc9f0';
      this.itemhint.textContent = 'one hit blocked';
    } else {
      this.itemname.textContent = '—';
      this.itemname.style.color = '#ffffff';
      this.itemhint.textContent = 'drive through a crate';
    }
    this.draft.style.display = p.drafting ? 'block' : 'none';
    if (p.drafting) this.draft.textContent = `SLIPSTREAM ${Math.round(p.draftCharge * 100)}%`;
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.banner.textContent = '';
        this.subbanner.textContent = '';
      }
    }
    this.drawMinimap(race, worldPositions);
  }

  showSplit(delta) {
    if (delta === null || delta === undefined) return;
    const sign = delta <= 0 ? '−' : '+';
    this.split.textContent = `SPLIT ${sign}${Math.abs(delta).toFixed(2)}`;
    this.split.style.color = delta <= 0 ? '#7bf1a8' : '#ff8fa3';
    this.splitTimer = 2.6;
  }
}
