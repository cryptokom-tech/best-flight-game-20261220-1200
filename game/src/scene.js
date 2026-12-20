// The world on screen: a Canvas 2D software renderer. A camera behind (or
// inside) the aircraft projects the sky, the sea and a heightfield mesh, then
// the strips, the rings, the trees, the buildings, the lighthouse and the
// boats, the aircraft's shadow and the aircraft itself. One shared camera
// object, built per frame, is what every painter here projects through.
import { FIELD, FONT, PALETTE, RING } from './config.js';

export const FOCAL = 514; // focal length in logical pixels, ~70 degree field of view
const MESH_ROWS = 26;
const MESH_COLS = 44;
const MESH_NEAR = 30;
const MESH_GROW = 1.22;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function mix(a, b, t) { return a + (b - a) * t; }

function hash01(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Gentle value noise for forest patches and brightness variation. */
function softNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash01(ix, iz);
  const b = hash01(ix + 1, iz);
  const c = hash01(ix, iz + 1);
  const d = hash01(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function shadeRgb(hex, f) {
  const c = hexRgb(hex);
  return [
    Math.round(clamp(c[0] * f, 0, 255)),
    Math.round(clamp(c[1] * f, 0, 255)),
    Math.round(clamp(c[2] * f, 0, 255)),
  ];
}

function shade(hex, f) {
  const c = shadeRgb(hex, f);
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function hazeColor(rgb, hazeHex, t) {
  const b = hexRgb(hazeHex);
  return `rgb(${Math.round(mix(rgb[0], b[0], t))},${Math.round(mix(rgb[1], b[1], t))},${Math.round(mix(rgb[2], b[2], t))})`;
}

/** Build the frame's camera: position, axes and a project() for world points. */
export function makeCamera(state) {
  const p = state.plane;
  const h = p.heading;
  const pitch = state.camera === 'cockpit' ? p.pitch : p.pitch * 0.5 - 0.05;
  const fx = Math.sin(h) * Math.cos(pitch);
  const fy = Math.sin(pitch);
  const fz = -Math.cos(h) * Math.cos(pitch);
  const rx = Math.cos(h);
  const rz = Math.sin(h);
  const ux = -Math.sin(h) * Math.sin(pitch);
  const uy = Math.cos(pitch);
  const uz = Math.cos(h) * Math.sin(pitch);
  let cx;
  let cy;
  let cz;
  if (state.camera === 'cockpit') {
    cx = p.x + Math.sin(h) * 1.2;
    cy = p.y + 1.15;
    cz = p.z - Math.cos(h) * 1.2;
  } else {
    cx = p.x - Math.sin(h) * 15;
    cy = p.y + 4.2;
    cz = p.z + Math.cos(h) * 15;
  }
  const rollA = -p.roll * 0.35;
  const cosR = Math.cos(rollA);
  const sinR = Math.sin(rollA);
  return {
    x: cx, y: cy, z: cz, fx, fy, fz, rx, rz, ux, uy, uz, cosR, sinR,
    project(px, py, pz) {
      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const czv = dx * fx + dy * fy + dz * fz;
      if (czv < 3) return null;
      const cxv = dx * rx + dz * rz;
      const cyv = dx * ux + dy * uy + dz * uz;
      const tx = cxv * cosR - cyv * sinR;
      const ty = cxv * sinR + cyv * cosR;
      return { x: FIELD.width / 2 + (tx / czv) * FOCAL, y: FIELD.height / 2 - (ty / czv) * FOCAL, d: czv };
    },
  };
}

function skyStops(tod) {
  if (tod === 'dusk') return PALETTE.skyDusk;
  if (tod === 'midday') return PALETTE.skyMidday;
  return PALETTE.skyMorning;
}

function sunDirection(tod) {
  if (tod === 'dusk') return { x: -0.94, y: 0.14, z: 0.31 };
  if (tod === 'midday') return { x: 0.3, y: 0.86, z: 0.42 };
  return { x: 0.83, y: 0.5, z: -0.24 };
}

// Fixed cloud puffs, placed once (deterministic, so screenshots repeat).
function makeClouds() {
  const clouds = [];
  let cs = 1234567;
  const crand = () => {
    cs = (cs * 1103515245 + 12345) & 0x7fffffff;
    return cs / 0x7fffffff;
  };
  for (let i = 0; i < 16; i += 1) {
    clouds.push({
      x: (crand() - 0.5) * 6000,
      z: (crand() - 0.5) * 6000,
      y: 380 + crand() * 160,
      w: 160 + crand() * 220,
    });
  }
  return clouds;
}

export function createScene(world) {
  const clouds = makeClouds();

  function drawSky(ctx, state, cam) {
    const stops = skyStops(state.timeOfDay);
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.55, stops[1]);
    grad.addColorStop(1, stops[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun with a warm glow.
    const sd = sunDirection(state.timeOfDay);
    const sun = cam.project(cam.x + sd.x * 3000, cam.y + sd.y * 3000, cam.z + sd.z * 3000);
    let sunX = FIELD.width * 0.72;
    let sunY = state.timeOfDay === 'dusk' ? 300 : 130;
    if (sun) { sunX = sun.x; sunY = sun.y; }
    const sunColor = state.timeOfDay === 'dusk' ? PALETTE.sunDusk : PALETTE.sunMorning;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
    glow.addColorStop(0, sunColor);
    glow.addColorStop(0.25, state.timeOfDay === 'dusk' ? 'rgba(255,154,60,0.45)' : 'rgba(255,243,196,0.5)');
    glow.addColorStop(1, 'rgba(255,154,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 150, sunY - 150, 300, 300);
    ctx.fillStyle = sunColor;
    ctx.beginPath();
    ctx.arc(sunX, sunY, state.timeOfDay === 'dusk' ? 26 : 20, 0, Math.PI * 2);
    ctx.fill();
    // Clouds as soft billboards.
    const tint = state.timeOfDay === 'dusk' ? 'rgba(255,214,170,0.38)' : 'rgba(255,255,255,0.42)';
    ctx.fillStyle = tint;
    for (let i = 0; i < clouds.length; i += 1) {
      const cl = clouds[i];
      const pt = cam.project(cl.x, cl.y, cl.z);
      if (!pt || pt.d > 4200) continue;
      const w = (cl.w * FOCAL) / pt.d;
      const h = w * 0.32;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return { sunX, sunY };
  }

  function drawSea(ctx, state, cam, sun) {
    // The horizon where the sea meets the sky, straight ahead at sea level.
    const far = cam.project(cam.x + cam.fx * 3000, 0, cam.z + cam.fz * 3000);
    const horizonY = far ? far.y : FIELD.height / 2;
    if (horizonY >= FIELD.height) return horizonY;
    const top = Math.max(0, horizonY);
    const grad = ctx.createLinearGradient(0, top, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.seaDeep);
    grad.addColorStop(1, PALETTE.seaShallow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, top, FIELD.width, FIELD.height - top);
    // Sun glints: a widening band of light streaks under the sun.
    ctx.fillStyle = PALETTE.seaGlint;
    for (let i = 0; i < 26; i += 1) {
      const t = hash01(i, 7);
      const y = top + 8 + t * (FIELD.height - top - 16);
      const spread = 30 + t * 260;
      const x = sun.sunX + (hash01(i, 13) - 0.5) * spread * 2;
      const w = 14 + t * 60;
      ctx.globalAlpha = 0.10 + 0.12 * (1 - t);
      ctx.fillRect(x - w / 2, y, w, 2);
    }
    ctx.globalAlpha = 1;
    return horizonY;
  }

  function groundColor(x, z, h, slope) {
    let base;
    if (h < 3.5) base = PALETTE.sand;
    else if (h > 95) base = PALETTE.rock;
    else if (softNoise(x / 260, z / 260) > 0.60) base = PALETTE.forest;
    else base = PALETTE.grass;
    const v = 0.97 + softNoise(x / 300 + 40, z / 300 + 40) * 0.06;
    const s = clamp(1 - slope * 0.03, 0.9, 1.04);
    return shadeRgb(base, v * s);
  }

  function drawTerrain(ctx, state, cam) {
    const haze = skyStops(state.timeOfDay)[2];
    // Mesh rows, far to near; each row's screen points are kept for the quads.
    const rows = [];
    let d = MESH_NEAR;
    for (let r = 0; r < MESH_ROWS; r += 1) {
      const halfW = d * 0.84 + 60;
      const pts = [];
      for (let c = 0; c <= MESH_COLS; c += 1) {
        const t = (c / MESH_COLS) * 2 - 1;
        const wx = cam.x + cam.fx * d + cam.rx * t * halfW;
        const wz = cam.z + cam.fz * d + cam.rz * t * halfW;
        const h = world.heightAt(wx, wz);
        const pt = cam.project(wx, h, wz);
        pts.push({ h, pt, x: wx, z: wz });
      }
      rows.push({ d, pts });
      d *= MESH_GROW;
    }
    for (let r = MESH_ROWS - 1; r >= 1; r -= 1) {
      const far = rows[r];
      const near = rows[r - 1];
      const hazeT = clamp(far.d / 2800, 0, 0.55);
      for (let c = 0; c < MESH_COLS; c += 1) {
        const a = far.pts[c];
        const b = far.pts[c + 1];
        const e = near.pts[c];
        const f = near.pts[c + 1];
        if (!a.pt || !b.pt || !e.pt || !f.pt) continue;
        const avg = (a.h + b.h + e.h + f.h) / 4;
        if (avg <= 0) continue; // the sea shows through here
        const slope = (f.h - a.h) / Math.max(1, Math.abs(f.x - a.x) + Math.abs(f.z - a.z));
        const color = hazeColor(groundColor(a.x, a.z, avg, slope), haze, hazeT);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.pt.x, a.pt.y);
        ctx.lineTo(b.pt.x, b.pt.y);
        ctx.lineTo(f.pt.x, f.pt.y);
        ctx.lineTo(e.pt.x, e.pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  function drawStrip(ctx, state, cam, strip) {
    const s = Math.sin(strip.heading);
    const c = Math.cos(strip.heading);
    const hl = strip.length / 2;
    const hw = strip.width / 2;
    const corner = (along, across) => cam.project(
      strip.x + along * s + across * c,
      strip.alt + 0.4,
      strip.z - along * c + across * s,
    );
    const p1 = corner(-hl, -hw);
    const p2 = corner(hl, -hw);
    const p3 = corner(hl, hw);
    const p4 = corner(-hl, hw);
    if (!p1 || !p2 || !p3 || !p4) return;
    const dist = Math.hypot(state.plane.x - strip.x, state.plane.z - strip.z);
    ctx.fillStyle = shade(PALETTE.runway, clamp(1.15 - dist / 4000, 0.6, 1));
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();
    // Centreline dashes.
    ctx.strokeStyle = PALETTE.runwayLine;
    ctx.lineWidth = Math.max(1, 260 / dist);
    for (let along = -hl + 30; along < hl - 20; along += 60) {
      const a = corner(along, 0);
      const b = corner(along + 28, 0);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Edge lights, brighter at dusk.
    const lit = state.timeOfDay === 'dusk';
    ctx.fillStyle = lit ? '#ffd27a' : '#fff6d8';
    for (let along = -hl; along <= hl; along += 55) {
      for (const across of [-hw - 2, hw + 2]) {
        const pt = corner(along, across);
        if (!pt) continue;
        const r = clamp(700 / dist, 1.2, 4);
        ctx.globalAlpha = lit ? 0.95 : 0.7;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // The strip's name, floating above the far threshold.
    const label = corner(hl * 0.8, 0);
    if (label && dist < 1800) {
      ctx.font = `700 15px ${FONT}`;
      ctx.fillStyle = PALETTE.hud;
      ctx.textAlign = 'center';
      ctx.fillText(strip.name, label.x, label.y - 14);
    }
  }

  function drawRing(ctx, state, cam, ring, isNext) {
    const dx = state.plane.x - ring.x;
    const dy = state.plane.y - ring.y;
    const dz = state.plane.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 3200) return;
    // The ring faces the aircraft: its plane is spanned by world-up and the
    // horizontal direction across the line of sight.
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    const pts = [];
    for (let i = 0; i <= 20; i += 1) {
      const a = (i / 20) * Math.PI * 2;
      const pt = cam.project(
        ring.x + rx * Math.cos(a) * RING.radius,
        ring.y + Math.sin(a) * RING.radius,
        ring.z + rz * Math.cos(a) * RING.radius,
      );
      pts.push(pt);
    }
    if (pts.some((pt) => pt === null)) return;
    const pulse = isNext ? 1 + 0.18 * Math.sin(state.elapsed * 4) : 1;
    const width = clamp((900 / dist) * pulse, 2, 14);
    ctx.strokeStyle = ring.passed ? 'rgba(120,220,130,0.85)' : PALETTE.ringGlow;
    ctx.lineWidth = width * 2.4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.strokeStyle = ring.passed ? '#7edc82' : PALETTE.ring;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  function drawProps(ctx, state, cam) {
    const items = [];
    const px = state.plane.x;
    const pz = state.plane.z;
    for (let i = 0; i < state.trees.length; i += 1) {
      const t = state.trees[i];
      const dx = t.x - px;
      const dz = t.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 2500 * 2500) continue;
      items.push({ kind: 'tree', d: Math.sqrt(d2), ...t });
    }
    for (let i = 0; i < state.buildings.length; i += 1) {
      const b = state.buildings[i];
      const dx = b.x - px;
      const dz = b.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 2500 * 2500) continue;
      items.push({ kind: 'building', d: Math.sqrt(d2), ...b });
    }
    const lh = state.lighthouse;
    items.push({ kind: 'lighthouse', d: Math.hypot(lh.x - px, lh.z - pz), ...lh });
    for (let i = 0; i < state.boats.length; i += 1) {
      const b = state.boats[i];
      items.push({ kind: 'boat', d: Math.hypot(b.x - px, b.z - pz), ...b });
    }
    items.sort((a, b) => b.d - a.d);
    const dusk = state.timeOfDay === 'dusk';
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.d < 12 || it.d > 2600) continue;
      const base = cam.project(it.x, it.h !== undefined ? it.h : 0, it.z);
      if (!base) continue;
      const scale = FOCAL / it.d;
      if (it.kind === 'tree') {
        const hPx = it.size * scale * 1.6;
        if (hPx < 2) continue;
        ctx.strokeStyle = '#5a3d24';
        ctx.lineWidth = Math.max(1, hPx * 0.08);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(base.x, base.y - hPx * 0.55);
        ctx.stroke();
        ctx.fillStyle = it.palm ? '#3f7d3a' : '#2f6b34';
        ctx.beginPath();
        ctx.arc(base.x, base.y - hPx * 0.7, hPx * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(base.x - hPx * 0.2, base.y - hPx * 0.55, hPx * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'building') {
        const wPx = it.w * scale;
        const hPx = it.ht * scale;
        if (hPx < 3) continue;
        ctx.fillStyle = '#e8dcc0';
        ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx, hPx);
        ctx.fillStyle = '#b0483a';
        ctx.beginPath();
        ctx.moveTo(base.x - wPx / 2, base.y - hPx);
        ctx.lineTo(base.x, base.y - hPx - hPx * 0.4);
        ctx.lineTo(base.x + wPx / 2, base.y - hPx);
        ctx.closePath();
        ctx.fill();
        if (dusk && wPx > 8) {
          ctx.fillStyle = '#ffd27a';
          ctx.fillRect(base.x - wPx * 0.25, base.y - hPx * 0.6, wPx * 0.14, hPx * 0.2);
          ctx.fillRect(base.x + wPx * 0.1, base.y - hPx * 0.6, wPx * 0.14, hPx * 0.2);
        }
      } else if (it.kind === 'lighthouse') {
        const hPx = 46 * scale;
        if (hPx < 4) continue;
        const wPx = Math.max(2, 9 * scale);
        ctx.fillStyle = '#f2ede2';
        ctx.fillRect(base.x - wPx / 2, base.y - hPx, wPx, hPx);
        ctx.fillStyle = '#c0392b';
        ctx.fillRect(base.x - wPx / 2, base.y - hPx * 0.72, wPx, hPx * 0.16);
        ctx.fillRect(base.x - wPx / 2, base.y - hPx * 0.36, wPx, hPx * 0.16);
        ctx.fillStyle = '#2c2f33';
        ctx.beginPath();
        ctx.arc(base.x, base.y - hPx - wPx * 0.4, wPx * 0.55, 0, Math.PI * 2);
        ctx.fill();
        // Rotating beam at dusk.
        if (dusk) {
          const a = state.elapsed * 0.9;
          const bx = base.x + Math.cos(a) * 130;
          const by = base.y - hPx - 6 + Math.sin(a) * 22;
          const grad = ctx.createLinearGradient(base.x, base.y - hPx, bx, by);
          grad.addColorStop(0, 'rgba(255,240,180,0.5)');
          grad.addColorStop(1, 'rgba(255,240,180,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(base.x, base.y - hPx - 4);
          ctx.lineTo(bx, by - 8);
          ctx.lineTo(bx, by + 8);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fff0b4';
          ctx.beginPath();
          ctx.arc(base.x, base.y - hPx - 4, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (it.kind === 'boat') {
        const wPx = 16 * scale;
        if (wPx < 2) continue;
        ctx.fillStyle = '#f2f6f8';
        ctx.beginPath();
        ctx.moveTo(base.x - wPx / 2, base.y);
        ctx.lineTo(base.x + wPx / 2, base.y);
        ctx.lineTo(base.x + wPx * 0.32, base.y - wPx * 0.28);
        ctx.lineTo(base.x - wPx * 0.32, base.y - wPx * 0.28);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawShadow(ctx, state, cam) {
    const p = state.plane;
    if (!p.airborne) return;
    const groundH = world.heightAt(p.x, p.z);
    const alt = p.y - groundH;
    if (alt > 500) return;
    const pt = cam.project(p.x, groundH + 0.5, p.z);
    if (!pt) return;
    const size = clamp(9000 / Math.max(20, alt), 8, 90);
    ctx.fillStyle = `rgba(10,20,25,${clamp(0.34 - alt / 1400, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, size, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAircraft(ctx, state, cam) {
    const p = state.plane;
    const pt = cam.project(p.x, p.y, p.z);
    if (!pt) return;
    const cx = pt.x;
    const cy = pt.y;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.roll * 0.65);
    // High wing, seen from behind and above: the nose points up-screen.
    const W = 210;
    const H = 150;
    // Spinning prop disc at the nose (the far end).
    ctx.fillStyle = 'rgba(200,210,220,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, -H * 0.52, 34, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Fuselage: tapered, tail (near) wide, nose (far) narrow.
    const fus = ctx.createLinearGradient(0, -H * 0.5, 0, H * 0.5);
    fus.addColorStop(0, '#f6efdd');
    fus.addColorStop(1, '#d9c9a8');
    ctx.fillStyle = fus;
    ctx.beginPath();
    ctx.moveTo(-13, -H * 0.52);
    ctx.quadraticCurveTo(-26, 0, -30, H * 0.42);
    ctx.quadraticCurveTo(0, H * 0.52, 30, H * 0.42);
    ctx.quadraticCurveTo(26, 0, 13, -H * 0.52);
    ctx.closePath();
    ctx.fill();
    // Teal cheatline along the fuselage, both sides.
    ctx.fillStyle = '#1f7a7a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 14, -H * 0.3);
      ctx.quadraticCurveTo(side * 24, 0.1 * H, side * 27, H * 0.36);
      ctx.lineTo(side * 19, H * 0.4);
      ctx.quadraticCurveTo(side * 17, 0.1 * H, side * 8, -H * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    // High wing across the middle.
    ctx.fillStyle = '#2a6f6f';
    ctx.beginPath();
    ctx.moveTo(-W / 2, -H * 0.08);
    ctx.quadraticCurveTo(0, -H * 0.2, W / 2, -H * 0.08);
    ctx.lineTo(W / 2, H * 0.04);
    ctx.quadraticCurveTo(0, -H * 0.06, -W / 2, H * 0.04);
    ctx.closePath();
    ctx.fill();
    // Tailplane and fin at the near end.
    ctx.fillStyle = '#2a6f6f';
    ctx.beginPath();
    ctx.moveTo(-64, H * 0.34);
    ctx.lineTo(64, H * 0.34);
    ctx.lineTo(52, H * 0.46);
    ctx.lineTo(-52, H * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e07840';
    ctx.beginPath();
    ctx.moveTo(-7, H * 0.3);
    ctx.lineTo(7, H * 0.3);
    ctx.lineTo(4, H * 0.52);
    ctx.lineTo(-4, H * 0.52);
    ctx.closePath();
    ctx.fill();
    // Nav lights: red left, green right, white strobe at the tail.
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(-W / 2 + 4, -H * 0.02, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#35d461';
    ctx.beginPath();
    ctx.arc(W / 2 - 4, -H * 0.02, 4, 0, Math.PI * 2);
    ctx.fill();
    if (Math.floor(state.elapsed * 2) % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, H * 0.52, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Paint the whole 3D scene for this frame (no HUD, no panels). */
  function drawWorld(ctx, state) {
    const cam = makeCamera(state);
    const sun = drawSky(ctx, state, cam);
    drawSea(ctx, state, cam, sun);
    drawTerrain(ctx, state, cam);
    for (let i = 0; i < state.strips.length; i += 1) drawStrip(ctx, state, cam, state.strips[i]);
    const next = world.nextRing();
    for (let i = 0; i < state.rings.length; i += 1) {
      if (state.rings[i].active) drawRing(ctx, state, cam, state.rings[i], state.rings[i] === next);
    }
    drawProps(ctx, state, cam);
    drawShadow(ctx, state, cam);
    if (state.camera === 'chase') drawAircraft(ctx, state, cam);
  }

  return { drawWorld };
}
