// Everything drawn on top of the 3D scene: the lit instrument panel in
// cockpit view, the HUD (compass, speed and altitude tapes, attitude ball,
// throttle and fuel, the objective card, warnings, messages), and the
// full-screen panels for the title, briefing, pause and sortie-over screens.
import { FIELD, FONT, PALETTE, PLANE } from './config.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }

export function createCockpit(world) {
  // Cached font strings, one per size/weight.
  const fonts = new Map();
  function text(ctx, value, x, y, size, color, align, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.fillText(value, x, y);
  }

  // --- round gauges ---------------------------------------------------------
  function drawGauge(ctx, cx, cy, r, label, value, min, max, format, warn) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const glow = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
    glow.addColorStop(0, '#3a444d');
    glow.addColorStop(1, '#161c21');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = '#4a545e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Ticks around the dial.
    ctx.strokeStyle = '#8fa3b0';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const x1 = cx + Math.cos(a) * (r - 4);
      const y1 = cy + Math.sin(a) * (r - 4);
      const x2 = cx + Math.cos(a) * (r - 11);
      const y2 = cy + Math.sin(a) * (r - 11);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = warn ? PALETTE.hudRed : PALETTE.hudAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
    ctx.stroke();
    ctx.fillStyle = '#cfe0ea';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, format(value), cx, cy + r * 0.52, 13, PALETTE.hud, 'center', true);
    text(ctx, label, cx, cy + r + 16, 12, PALETTE.muted, 'center');
  }

  /** The blue/brown ball: horizon line, rolled by the bank, shifted by pitch. */
  function drawBall(ctx, cx, cy, r, roll, pitch) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const pitchPx = clamp(pitch, -0.6, 0.6) * r * 1.6;
    ctx.fillStyle = '#3f8fd2';
    ctx.fillRect(-r, -r + pitchPx, r * 2, r);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-r, pitchPx, r * 2, r);
    ctx.strokeStyle = '#e8f4ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r, pitchPx);
    ctx.lineTo(r, pitchPx);
    ctx.stroke();
    ctx.restore();
  }

  function drawAttitudeGauge(ctx, cx, cy, r, state) {
    const p = state.plane;
    drawBall(ctx, cx, cy, r, p.roll, p.pitch);
    ctx.strokeStyle = '#4a545e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed wings marker.
    ctx.strokeStyle = PALETTE.hudAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.moveTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.55, cy);
    ctx.stroke();
    ctx.fillStyle = '#cfe0ea';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'ATT', cx, cy + r + 16, 12, PALETTE.muted, 'center');
  }

  // --- cockpit view ----------------------------------------------------------
  function drawCockpitPanel(ctx, state) {
    const p = state.plane;
    // Nose cowl peeking over the panel.
    ctx.fillStyle = '#20262b';
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 190, FIELD.height);
    ctx.quadraticCurveTo(FIELD.width / 2 - 150, 512, FIELD.width / 2, 500);
    ctx.quadraticCurveTo(FIELD.width / 2 + 150, 512, FIELD.width / 2 + 190, FIELD.height);
    ctx.closePath();
    ctx.fill();
    // Glareshield.
    ctx.fillStyle = '#14181c';
    ctx.fillRect(0, 508, FIELD.width, 26);
    // Instrument panel.
    const panel = ctx.createLinearGradient(0, 534, 0, FIELD.height);
    panel.addColorStop(0, PALETTE.panelLit);
    panel.addColorStop(1, '#12161a');
    ctx.fillStyle = panel;
    ctx.fillRect(0, 534, FIELD.width, FIELD.height - 534);
    ctx.fillStyle = 'rgba(255,176,46,0.10)';
    ctx.fillRect(0, 534, FIELD.width, 3);
    const knots = p.speed * 1.94384;
    const altFt = p.y * 3.28084;
    const hdg = ((p.heading * 180) / Math.PI % 360 + 360) % 360;
    const fuelPct = (p.fuel / PLANE.fuelMax) * 100;
    const gy = 622;
    drawGauge(ctx, 300, gy, 44, 'SPD kt', knots, 0, 160, (v) => fmtInt(v), knots < 40 && p.airborne);
    drawAttitudeGauge(ctx, 470, gy, 44, state);
    drawGauge(ctx, 640, gy, 44, 'ALT ft', altFt, 0, 3000, (v) => fmtInt(v), false);
    drawGauge(ctx, 810, gy, 44, 'HDG', hdg, 0, 360, (v) => `${String(Math.round(v)).padStart(3, '0')}°`, false);
    drawGauge(ctx, 980, gy, 44, 'VSI', p.vs * 196.85, -2000, 2000, (v) => fmtInt(v), false);
    // Fuel gauge, small, at the right end.
    drawGauge(ctx, 1140, gy, 34, 'FUEL', fuelPct, 0, 100, (v) => `${Math.round(v)}%`, fuelPct < 15);
    // Flaps + throttle lamps, above the THR/FUEL bars.
    text(ctx, p.flaps ? 'FLAPS DOWN' : 'FLAPS UP', 60, 556, 14, p.flaps ? PALETTE.hudAmber : PALETTE.muted, 'left', true);
    text(ctx, `THR ${Math.round(p.throttle * 100)}%`, 60, 580, 14, PALETTE.hud, 'left', true);
    text(ctx, p.airborne ? 'AIRBORNE' : 'ON GROUND', 60, 604, 14, p.airborne ? '#7edc82' : PALETTE.muted, 'left', true);
    // Windshield pillars, slim.
    ctx.fillStyle = '#14181c';
    ctx.beginPath();
    ctx.moveTo(0, 508);
    ctx.lineTo(30, 0);
    ctx.lineTo(56, 0);
    ctx.lineTo(30, 508);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(FIELD.width, 508);
    ctx.lineTo(FIELD.width - 30, 0);
    ctx.lineTo(FIELD.width - 56, 0);
    ctx.lineTo(FIELD.width - 30, 508);
    ctx.closePath();
    ctx.fill();
  }

  // --- HUD -------------------------------------------------------------------
  function headingDeg(p) {
    return ((p.heading * 180) / Math.PI % 360 + 360) % 360;
  }

  function drawCompass(ctx, state) {
    const p = state.plane;
    const hdg = headingDeg(p);
    const cx = FIELD.width / 2;
    ctx.fillStyle = 'rgba(10,18,24,0.55)';
    ctx.fillRect(cx - 210, 12, 420, 34);
    ctx.strokeStyle = 'rgba(232,244,255,0.25)';
    ctx.strokeRect(cx - 210, 12, 420, 34);
    const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -60; d <= 60; d += 5) {
      let h = Math.round(hdg + d);
      h = ((h % 360) + 360) % 360;
      const x = cx + d * 3.2;
      const major = h % 15 === 0;
      ctx.strokeStyle = PALETTE.hud;
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, major ? 30 : 25);
      ctx.stroke();
      if (cardinals[h] !== undefined) text(ctx, cardinals[h], x, 42, 13, PALETTE.hud, 'center', true);
      else if (h % 30 === 0) text(ctx, String(h).padStart(3, '0'), x, 42, 11, PALETTE.hudDim, 'center');
    }
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.beginPath();
    ctx.moveTo(cx - 7, 12);
    ctx.lineTo(cx + 7, 12);
    ctx.lineTo(cx, 22);
    ctx.closePath();
    ctx.fill();
    text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, 62, 14, PALETTE.hud, 'center', true);
  }

  function drawTape(ctx, x, value, unit, min, max, format, warn) {
    const cy = 300;
    const h = 260;
    ctx.fillStyle = 'rgba(10,18,24,0.55)';
    ctx.fillRect(x - 34, cy - h / 2, 68, h);
    const span = max - min;
    const pxPerUnit = h / span;
    const step = span > 1000 ? 500 : span > 200 ? 50 : 10;
    for (let v = Math.floor(min / step) * step; v <= max; v += step) {
      const y = cy - (v - value) * pxPerUnit;
      if (y < cy - h / 2 || y > cy + h / 2) continue;
      ctx.strokeStyle = 'rgba(232,244,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(x - 30, y);
      ctx.lineTo(x - 20, y);
      ctx.stroke();
      text(ctx, format(v), x - 36, y + 4, 11, PALETTE.hudDim, 'right');
    }
    ctx.fillStyle = warn ? PALETTE.hudRed : 'rgba(232,244,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(x - 34, cy - 12);
    ctx.lineTo(x - 44, cy);
    ctx.lineTo(x - 34, cy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(10,18,24,0.8)';
    ctx.fillRect(x - 34, cy - 13, 68, 26);
    text(ctx, format(value), x, cy + 5, 15, warn ? PALETTE.hudRed : PALETTE.hud, 'center', true);
    text(ctx, unit, x, cy + h / 2 + 16, 12, PALETTE.muted, 'center');
  }

  function drawAttitudeBall(ctx, state) {
    const p = state.plane;
    const cx = FIELD.width / 2;
    const cy = 636;
    const r = 46;
    drawBall(ctx, cx, cy, r, p.roll, p.pitch);
    ctx.strokeStyle = 'rgba(232,244,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.hudAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.moveTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.55, cy);
    ctx.stroke();
  }

  function drawHud(ctx, state, screen) {
    const p = state.plane;
    const run = state.run;
    const knots = p.speed * 1.94384;
    const altFt = p.y * 3.28084;
    const stall = p.flaps ? PLANE.stallFlaps : PLANE.stallClean;
    drawCompass(ctx, state);
    drawTape(ctx, 64, knots, 'KT', 0, 160, (v) => fmtInt(v), p.airborne && knots < stall * 1.94384 + 6);
    drawTape(ctx, FIELD.width - 64, altFt, 'FT', 0, 3000, (v) => fmtInt(v), false);
    if (state.camera === 'chase') drawAttitudeBall(ctx, state);
    // Throttle + fuel bars, bottom left.
    const fuelFrac = p.fuel / PLANE.fuelMax;
    ctx.fillStyle = 'rgba(10,18,24,0.55)';
    ctx.fillRect(24, 640, 220, 56);
    text(ctx, 'THR', 34, 662, 12, PALETTE.muted, 'left', true);
    ctx.fillStyle = '#2a343c';
    ctx.fillRect(80, 650, 150, 10);
    ctx.fillStyle = PALETTE.hudAmber;
    ctx.fillRect(80, 650, 150 * p.throttle, 10);
    text(ctx, 'FUEL', 34, 686, 12, PALETTE.muted, 'left', true);
    ctx.fillStyle = '#2a343c';
    ctx.fillRect(80, 674, 150, 10);
    ctx.fillStyle = fuelFrac < 0.15 ? PALETTE.hudRed : '#7edc82';
    ctx.fillRect(80, 674, 150 * fuelFrac, 10);
    text(ctx, p.flaps ? 'FLAPS' : '', 240, 662, 12, PALETTE.hudAmber, 'left', true);
    text(ctx, run.cargo ? 'CARGO ABOARD' : '', 240, 686, 12, PALETTE.hudAmber, 'left', true);
    // Objective card, top left.
    const sortie = world.sorties[run.sortie];
    ctx.fillStyle = 'rgba(10,18,24,0.55)';
    ctx.fillRect(24, 64, 330, 116);
    text(ctx, sortie.name, 36, 88, 16, PALETTE.hudAmber, 'left', true);
    const objective = run.objectives[run.objectiveIndex];
    text(ctx, objective ? objective.text : 'Sortie complete — free flight', 36, 112, 14, PALETTE.hud, 'left');
    // Distance to the current target.
    let target = null;
    let targetLabel = '';
    const ring = world.nextRing();
    if (objective && objective.id === 'ring' && ring) { target = ring; targetLabel = 'RING'; }
    else if (objective && (objective.id === 'land' || objective.id === 'deliver')) {
      const strip = world.stripById(sortie.landStrip);
      target = { x: strip.x, y: strip.alt, z: strip.z };
      targetLabel = strip.name.toUpperCase();
    } else if (objective && objective.id === 'cargo') {
      const strip = world.stripById(sortie.cargoStrip);
      target = { x: strip.x, y: strip.alt, z: strip.z };
      targetLabel = strip.name.toUpperCase();
    }
    if (target) {
      const d = Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z);
      text(ctx, `${targetLabel}  ${fmtInt(d)} m`, 36, 136, 14, PALETTE.hudDim, 'left', true);
    }
    text(ctx, `SCORE ${fmtInt(run.score)}`, 36, 160, 14, PALETTE.hud, 'left', true);
    if (sortie.timeLimit && run.cargo && !run.completed) {
      const t = Math.max(0, run.timer);
      const mm = Math.floor(t / 60);
      const ss = Math.floor(t % 60);
      text(ctx, `TIME ${mm}:${String(ss).padStart(2, '0')}`, 330, 88, 16, t < 30 ? PALETTE.hudRed : PALETTE.hudAmber, 'right', true);
    }
    // Warnings, centre screen.
    const blink = Math.floor(state.elapsed * 3) % 2 === 0;
    let warnY = 170;
    if (p.airborne && p.speed < stall + 3 && blink) {
      text(ctx, 'STALL', FIELD.width / 2, warnY, 34, PALETTE.hudRed, 'center', true);
      warnY += 40;
    }
    if (p.airborne && p.vs < -2) {
      const aheadH = world.heightAt(p.x + Math.sin(p.heading) * 350, p.z - Math.cos(p.heading) * 350);
      if (p.y - aheadH < 45 && blink) {
        text(ctx, 'PULL UP', FIELD.width / 2, warnY, 34, PALETTE.hudRed, 'center', true);
        warnY += 40;
      }
    }
    if (fuelFrac < 0.15 && blink) {
      text(ctx, 'LOW FUEL', FIELD.width / 2, warnY, 30, PALETTE.hudRed, 'center', true);
    }
    // Transient messages, below the objective card so they never cover it,
    // on a dark pill so they read over sky, sea or land.
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < state.messages.length; i += 1) {
      const m = state.messages[i];
      const remain = m.until - state.elapsed;
      ctx.globalAlpha = clamp(remain / 1.5, 0, 1);
      ctx.font = `700 19px ${FONT}`;
      const mw = ctx.measureText(m.text).width;
      ctx.fillStyle = 'rgba(10,18,24,0.6)';
      ctx.fillRect(FIELD.width / 2 - mw / 2 - 14, 188 + i * 26, mw + 28, 26);
      text(ctx, m.text, FIELD.width / 2, 208 + i * 26, 19, PALETTE.hud, 'center', true);
    }
    ctx.globalAlpha = 1;
    // Flight-path marker at screen centre.
    ctx.strokeStyle = 'rgba(232,244,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(FIELD.width / 2, FIELD.height / 2 - 20, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 16, FIELD.height / 2 - 20);
    ctx.lineTo(FIELD.width / 2 - 24, FIELD.height / 2 - 20);
    ctx.moveTo(FIELD.width / 2 + 16, FIELD.height / 2 - 20);
    ctx.lineTo(FIELD.width / 2 + 24, FIELD.height / 2 - 20);
    ctx.stroke();
    if (screen === 'play') {
      text(ctx, '[C] camera  [F] flaps  [P] pause  [M] sound', FIELD.width - 24, FIELD.height - 16, 12, PALETTE.muted, 'right');
    }
  }

  // --- full-screen panels ------------------------------------------------------
  function drawPanel(ctx, title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 32 + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    ctx.fillStyle = 'rgba(12,18,23,0.88)';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = accent || PALETTE.hudAmber;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.textBaseline = 'alphabetic';
    text(ctx, title, FIELD.width / 2, y + 64, 44, PALETTE.text, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(ctx, lines[i], FIELD.width / 2, y + 116 + i * 32, 19, PALETTE.muted, 'center');
    }
    text(ctx, prompt, FIELD.width / 2, y + height - 30, 20, accent || PALETTE.hudAmber, 'center', true);
  }

  function drawTitle(ctx, state, best) {
    const sortie = world.sorties[state.run.sortie];
    drawPanel(ctx, 'CAKRAWALA', [
      'Archipelago Air Mail — fly the mail between the islands.',
      '',
      `1  ${world.sorties[0].name} — morning, four bay rings`,
      `2  ${world.sorties[1].name} — midday, cargo against the clock`,
      `3  ${world.sorties[2].name} — dusk, five rings through the volcano valley`,
      '',
      'Mouse / WASD / arrows — stick   Shift / Ctrl — throttle   Space — brake',
      'F — flaps   C — chase / cockpit   P — pause   M — sound',
      `Best score ${fmtInt(best)}`,
    ], `Press 1, 2 or 3 — or Enter for ${sortie.name}`);
  }

  function drawBriefing(ctx, state) {
    const sortie = world.sorties[state.run.sortie];
    drawPanel(ctx, sortie.name, [sortie.brief, '', `Rings: ${sortie.rings.length}   Fuel: full   Wind: ${sortie.wind} m/s`], 'Enter — fly   Esc — back to title');
  }

  function drawOver(ctx, state, best) {
    const run = state.run;
    if (run.completed) {
      drawPanel(ctx, 'Sortie Complete!', [
        `${world.sorties[run.sortie].name} — ${run.landedQuality || 'landed'}`,
        `Rings ${run.ringsPassed}   Score ${fmtInt(run.score)}   Best ${fmtInt(best)}`,
      ], 'Enter — next sortie   R — fly it again');
    } else {
      drawPanel(ctx, 'Sortie Failed', [
        run.failReason || 'The sortie ended.',
        `Score ${fmtInt(run.score)}   Best ${fmtInt(best)}`,
      ], 'R — retry   Enter — back to title');
    }
  }

  return { drawCockpitPanel, drawHud, drawPanel, drawTitle, drawBriefing, drawOver };
}
