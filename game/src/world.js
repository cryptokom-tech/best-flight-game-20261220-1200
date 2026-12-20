// The game's rules and state, with no drawing and no browser in it: the
// archipelago, the aircraft and its flight model, the rings, the strips and
// the three sorties. step() moves the world one fixed step and reports what
// happened as bit flags, so the caller can react (a chime, a thud, an
// announcement) without the world knowing about screens.
//
// Axes: x east, z south, y up, all in metres. Heading 0 is north (-z) and
// grows clockwise. Nothing here allocates after createWorld returns.
import { CARGO, PLANE, RING, STEP, WORLD } from './config.js';

export const EVENT_RING = 1;
export const EVENT_LAND = 2;
export const EVENT_CRASH = 4;
export const EVENT_OVER = 8;
export const EVENT_CARGO = 16;
export const EVENT_REFUEL = 32;

const G = 9.81;
const GEAR = 1.2; // fuselage height above the ground while parked

// --- seeded value noise: a hash of lattice points, smoothed into hills ----
function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth01(t) { return t * t * (3 - 2 * t); }

function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth01(x - ix);
  const fz = smooth01(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z, seed) {
  return valueNoise(x, z, seed) * 0.55
    + valueNoise(x * 2.13 + 7.7, z * 2.13 + 3.1, seed + 5) * 0.3
    + valueNoise(x * 4.31 + 13.7, z * 4.31 + 9.4, seed + 11) * 0.15;
}

// --- the archipelago -------------------------------------------------------
const ISLANDS = [
  { name: 'Pulau Induk', x: -900, z: -700, r: 950, h: 95 },
  { name: 'Pulau Pelabuhan', x: 700, z: -900, r: 700, h: 72 },
  { name: 'Pulau Mercusuar', x: 1500, z: 900, r: 650, h: 82 },
  { name: 'Pulau Kelapa', x: -1800, z: 1200, r: 500, h: 58 },
  { name: 'Pulau Karang', x: 200, z: 1600, r: 420, h: 44 },
  { name: 'Gunung Api', x: -400, z: -2200, r: 620, h: 150 },
  { name: 'Pulau Timur', x: 2200, z: -1600, r: 450, h: 56 },
];

// Runway strips: a flat bench, edge lights, a windsock, a few buildings.
export const STRIPS = [
  {
    id: 'home', name: 'Pulau Induk', x: -550, z: -500, heading: Math.PI / 2,
    length: 700, width: 26, alt: WORLD.homeStripAlt,
  },
  {
    id: 'harbor', name: 'Pulau Pelabuhan', x: 700, z: -900, heading: Math.PI / 2,
    length: 560, width: 24, alt: 9,
  },
  {
    id: 'light', name: 'Pulau Mercusuar', x: 1500, z: 700, heading: 0,
    length: 520, width: 22, alt: WORLD.lightStripAlt,
  },
];

const SORTIES = [
  {
    name: 'Latihan Pagi', tod: 'morning', wind: 2,
    brief: 'Take off from Pulau Induk, thread the four bay rings, and land back home.',
    rings: [
      { x: -100, y: 150, z: -650 },
      { x: 350, y: 170, z: -850 },
      { x: 650, y: 160, z: -450 },
      { x: 100, y: 150, z: -250 },
    ],
    landStrip: 'home',
  },
  {
    name: 'Kargo Pelabuhan', tod: 'midday', wind: 3,
    brief: 'Land at Pulau Pelabuhan, load the mail crates, and deliver them to the lighthouse strip before the clock runs out.',
    rings: [
      { x: 1150, y: 160, z: -350 },
      { x: 1450, y: 180, z: 250 },
      { x: 1500, y: 150, z: 650 },
    ],
    landStrip: 'light',
    cargoStrip: 'harbor',
    timeLimit: CARGO.timeLimit,
  },
  {
    name: 'Senja Badai', tod: 'dusk', wind: 6,
    brief: 'Dusk run through the volcano valley: five rings, gusting wind, and a short-strip landing at the lighthouse.',
    rings: [
      { x: -650, y: 190, z: -1400 },
      { x: -400, y: 230, z: -1900 },
      { x: 100, y: 200, z: -1700 },
      { x: 700, y: 180, z: -1100 },
      { x: 1300, y: 170, z: -200 },
    ],
    landStrip: 'light',
  },
];

/** Along/across coordinates on a strip, in metres from its centre. */
function stripLocal(strip, x, z) {
  const dx = x - strip.x;
  const dz = z - strip.z;
  const s = Math.sin(strip.heading);
  const c = Math.cos(strip.heading);
  return { along: dx * s - dz * c, across: dx * c + dz * s };
}

export function createWorld(random) {
  const seed = Math.floor(random() * 100000) | 0;

  function islandBump(x, z) {
    let sum = 0;
    for (let i = 0; i < ISLANDS.length; i += 1) {
      const isl = ISLANDS[i];
      const dx = x - isl.x;
      const dz = z - isl.z;
      const d2 = dx * dx + dz * dz;
      const sigma = isl.r / 2.1;
      sum += isl.h * Math.exp(-d2 / (2 * sigma * sigma));
    }
    return sum;
  }

  function heightAt(x, z) {
    const base = islandBump(x, z);
    const land = Math.max(0, Math.min(1, base / 30));
    let h = base + (fbm(x / 170, z / 170, seed) - 0.5) * 26 * land - 8;
    // Flatten a bench under every strip so each runway sits level.
    for (let i = 0; i < STRIPS.length; i += 1) {
      const strip = STRIPS[i];
      const local = stripLocal(strip, x, z);
      const halfL = strip.length / 2;
      const halfW = strip.width / 2 + 40;
      if (Math.abs(local.along) < halfL + 70 && Math.abs(local.across) < halfW + 70) {
        const ax = Math.max(0, Math.min(1, (halfL + 70 - Math.abs(local.along)) / 70));
        const az = Math.max(0, Math.min(1, (halfW + 70 - Math.abs(local.across)) / 70));
        const w = Math.min(ax, az);
        h = h * (1 - w) + strip.alt * w;
      }
    }
    return h;
  }

  // Trees, buildings, boats and the lighthouse, placed once from the seed.
  const trees = [];
  for (let i = 0; i < ISLANDS.length; i += 1) {
    const isl = ISLANDS[i];
    const count = Math.floor(isl.r / 14);
    for (let n = 0; n < count; n += 1) {
      const a = random() * Math.PI * 2;
      const d = Math.sqrt(random()) * isl.r * 0.92;
      const x = isl.x + Math.cos(a) * d;
      const z = isl.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h > 4) trees.push({ x, z, h, size: 6 + random() * 9, palm: random() < 0.4 });
    }
  }
  const buildings = [];
  for (let i = 0; i < STRIPS.length; i += 1) {
    const strip = STRIPS[i];
    for (let n = 0; n < 5; n += 1) {
      const along = (random() - 0.5) * strip.length * 0.7;
      const side = random() < 0.5 ? -1 : 1;
      const across = side * (strip.width / 2 + 26 + random() * 30);
      const s = Math.sin(strip.heading);
      const c = Math.cos(strip.heading);
      const x = strip.x + along * s + across * c;
      const z = strip.z - along * c + across * s;
      buildings.push({ x, z, h: heightAt(x, z), w: 14 + random() * 12, dep: 10 + random() * 8, ht: 7 + random() * 6 });
    }
  }
  const lighthouse = { x: 1500, z: 1150, h: heightAt(1500, 1150) };
  const boats = [];
  for (let n = 0; n < 6; n += 1) {
    const a = random() * Math.PI * 2;
    boats.push({ x: 700 + Math.cos(a) * (520 + random() * 200), z: -900 + Math.sin(a) * (520 + random() * 200), heading: random() * Math.PI * 2 });
  }

  const plane = {
    x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0,
    speed: 0, vs: 0, throttle: 0, flaps: false,
    airborne: false, fuel: PLANE.fuelMax, damage: 0,
  };
  const run = {
    sortie: 0, objectives: [], objectiveIndex: 0, score: 0,
    timer: 0, cargo: false, completed: false, failed: false,
    failReason: '', landedQuality: '', ringsPassed: 0, refuelHold: 0, loadHold: 0,
  };
  const rings = [];
  for (let i = 0; i < 5; i += 1) rings.push({ x: 0, y: 0, z: 0, passed: false, active: false });
  const messages = [];
  let lastTakeoffAt = -100;
  const state = {
    plane, run, rings, strips: STRIPS, islands: ISLANDS, trees, buildings,
    lighthouse, boats, messages, camera: 'chase', timeOfDay: 'morning',
    wind: 2, elapsed: 0, seed,
  };

  function stripById(id) {
    for (let i = 0; i < STRIPS.length; i += 1) if (STRIPS[i].id === id) return STRIPS[i];
    return STRIPS[0];
  }

  function message(text, seconds) {
    messages.push({ text, until: state.elapsed + (seconds || 4) });
    if (messages.length > 4) messages.shift();
  }

  function buildObjectives() {
    const sortie = SORTIES[state.run.sortie];
    const list = [{ id: 'takeoff', text: `Take off from ${stripById('home').name}` }];
    // The cargo run loads the mail first, then flies its rings on the way out.
    if (sortie.cargoStrip) {
      list.push({ id: 'cargo', text: `Land at ${stripById(sortie.cargoStrip).name} and load the mail` });
    }
    for (let i = 0; i < sortie.rings.length; i += 1) {
      list.push({ id: 'ring', text: `Fly through ring ${i + 1} of ${sortie.rings.length}` });
    }
    if (sortie.cargoStrip) {
      list.push({ id: 'deliver', text: `Deliver the mail to ${stripById(sortie.landStrip).name}` });
    } else {
      list.push({ id: 'land', text: `Land at ${stripById(sortie.landStrip).name}` });
    }
    return list;
  }

  function reset(sortieIndex) {
    const sortie = SORTIES[sortieIndex || 0];
    state.run.sortie = sortieIndex || 0;
    state.timeOfDay = sortie.tod;
    state.wind = sortie.wind;
    state.camera = 'chase';
    state.elapsed = 0;
    state.messages.length = 0;
    const home = stripById('home');
    const s = Math.sin(home.heading);
    const c = Math.cos(home.heading);
    // Parked at the west end of the home strip, facing down it.
    plane.x = home.x - s * (home.length / 2 - 60);
    plane.z = home.z + c * (home.length / 2 - 60);
    plane.y = home.alt + GEAR;
    plane.heading = home.heading;
    plane.pitch = 0;
    plane.roll = 0;
    plane.speed = 0;
    plane.vs = 0;
    plane.throttle = 0;
    plane.flaps = false;
    plane.airborne = false;
    plane.fuel = PLANE.fuelMax;
    plane.damage = 0;
    run.objectives = buildObjectives();
    run.objectiveIndex = 0;
    run.score = 0;
    run.timer = sortie.timeLimit || 0;
    run.cargo = false;
    run.completed = false;
    run.failed = false;
    run.failReason = '';
    run.landedQuality = '';
    run.ringsPassed = 0;
    run.refuelHold = 0;
    run.loadHold = 0;
    for (let i = 0; i < rings.length; i += 1) {
      const def = sortie.rings[i];
      rings[i].active = !!def;
      rings[i].passed = false;
      if (def) { rings[i].x = def.x; rings[i].y = def.y; rings[i].z = def.z; }
    }
    message(`${sortie.name} — ${sortie.brief}`, 6);
  }

  function currentObjective() {
    return run.objectives[run.objectiveIndex] || null;
  }

  function nextRing() {
    for (let i = 0; i < rings.length; i += 1) {
      if (rings[i].active && !rings[i].passed) return rings[i];
    }
    return null;
  }

  function onStrip(strip) {
    const local = stripLocal(strip, plane.x, plane.z);
    // The flat bench beside the asphalt counts too: landing on the grass next
    // to the strip is still a landing there, just not a pretty one.
    return Math.abs(local.along) < strip.length / 2 && Math.abs(local.across) < strip.width / 2 + 14;
  }

  function stripAligned(strip) {
    let diff = Math.abs(plane.heading - strip.heading) % Math.PI;
    if (diff > Math.PI / 2) diff = Math.PI - diff;
    return diff < 0.35;
  }

  /** Put the aircraft exactly where asked (screenshot staging, crash recovery). */
  function place(pose) {
    if (pose.x !== undefined) plane.x = pose.x;
    if (pose.y !== undefined) plane.y = pose.y;
    if (pose.z !== undefined) plane.z = pose.z;
    if (pose.heading !== undefined) plane.heading = pose.heading;
    if (pose.pitch !== undefined) plane.pitch = pose.pitch;
    if (pose.roll !== undefined) plane.roll = pose.roll;
    if (pose.speed !== undefined) plane.speed = pose.speed;
    if (pose.throttle !== undefined) plane.throttle = pose.throttle;
    if (pose.flaps !== undefined) plane.flaps = pose.flaps;
    if (pose.airborne !== undefined) plane.airborne = pose.airborne;
    if (pose.fuel !== undefined) plane.fuel = pose.fuel;
  }

  // --- one fixed step, in phases -------------------------------------------
  function steer(dt, input) {
    const stick = input.stick();
    const throttleDelta = input.throttle();
    plane.throttle = Math.max(0, Math.min(1, plane.throttle + throttleDelta * 0.45 * dt));
    // Bank chases the stick; pitch does too, but only once airborne (on the
    // ground the stick only rotates the nose past rotation speed).
    const targetBank = stick.roll * PLANE.maxBank;
    const bankStep = PLANE.bankRate * dt;
    plane.roll += Math.max(-bankStep, Math.min(bankStep, targetBank - plane.roll));
    const targetPitch = plane.airborne
      ? (stick.pitch >= 0 ? stick.pitch * PLANE.maxPitchUp : stick.pitch * -PLANE.maxPitchDown)
      : (plane.speed > PLANE.rotation && stick.pitch > 0 ? 0.14 : 0);
    const pitchStep = PLANE.pitchRate * dt;
    plane.pitch += Math.max(-pitchStep, Math.min(pitchStep, targetPitch - plane.pitch));
    return stick;
  }

  function fly(dt, input, stick) {
    const stall = plane.flaps ? PLANE.stallFlaps : PLANE.stallClean;
    // Speed: thrust against drag and the climb, brakes on the ground.
    const engineOut = plane.fuel <= 0;
    const thrust = engineOut ? 0 : plane.throttle * PLANE.thrust * (1 - (plane.speed / PLANE.max) * 0.4);
    const drag = PLANE.drag * plane.speed * plane.speed + (plane.airborne ? 0 : plane.speed * 0.25);
    let accel = thrust - drag - G * Math.sin(plane.pitch) * 0.55;
    if (!plane.airborne && input.brake()) accel -= 9;
    plane.speed = Math.max(0, plane.speed + accel * dt);
    // Dusk gusts ride on the steady wind.
    const gust = state.timeOfDay === 'dusk'
      ? Math.sin(state.elapsed * 0.7) * 1.5 + Math.sin(state.elapsed * 1.9) * 0.8
      : 0;
    const windX = state.wind + gust;
    if (plane.airborne) {
      // Banked turn, lift from speed and pitch, and a sink when slow.
      plane.heading += Math.tan(plane.roll) * (G / Math.max(plane.speed, 12)) * dt;
      const lift = Math.max(0, Math.min(1.15, plane.speed / stall));
      const climb = plane.speed * Math.sin(plane.pitch) * lift;
      const sink = plane.speed < stall ? (stall - plane.speed) * 1.4 : 0;
      plane.vs = climb - sink;
    } else {
      // Taxi steering: a little heading authority from the stick at speed.
      plane.heading += stick.roll * 0.35 * Math.min(1, plane.speed / 20) * dt;
      plane.vs = 0;
      plane.y = heightAt(plane.x, plane.z) + GEAR;
    }
    const groundSpeed = plane.speed * Math.cos(plane.pitch);
    plane.x += Math.sin(plane.heading) * groundSpeed * dt + windX * dt * 0.12;
    plane.z += -Math.cos(plane.heading) * groundSpeed * dt;
    plane.y += plane.vs * dt;
  }

  function burnFuel(dt) {
    if (plane.throttle > 0 && plane.fuel > 0) {
      plane.fuel = Math.max(0, plane.fuel - PLANE.burnPerSec * (0.25 + plane.throttle) * dt);
    }
    if (plane.fuel <= 0 && !run.failed) message('OUT OF FUEL — glide to a strip!', 3);
  }

  function touchGround(objective) {
    const sortie = SORTIES[state.run.sortie];
    const groundH = heightAt(plane.x, plane.z);
    // Lift-off: fast enough, nose up, and above stall.
    if (!plane.airborne && plane.speed > PLANE.rotation && plane.pitch > 0.1 && plane.speed > (plane.flaps ? PLANE.stallFlaps : PLANE.stallClean) * 0.9) {
      plane.airborne = true;
      lastTakeoffAt = state.elapsed;
      if (objective && objective.id === 'takeoff') {
        run.objectiveIndex += 1;
        message('Airborne!', 3);
      }
      return 0;
    }
    if (!plane.airborne || plane.y > groundH + GEAR) return 0;
    // Touchdown. Still climbing through the ground line means rotating off
    // the runway: stay on the ground line, no touchdown yet.
    if (plane.vs > 0.5) {
      plane.y = groundH + GEAR;
      return 0;
    }
    const touchdownVs = plane.vs;
    plane.airborne = false;
    plane.vs = 0;
    if (groundH <= 0.5) {
      run.failed = true;
      run.failReason = 'Ditched in the sea';
      return EVENT_CRASH;
    }
    if (Math.abs(touchdownVs) > 4.5 || plane.speed > 48) {
      run.failed = true;
      run.failReason = Math.abs(touchdownVs) > 4.5 ? 'Crashed on landing — too hard' : 'Crashed on landing — too fast';
      return EVENT_CRASH;
    }
    // A landing. Quality by vertical speed; only a landing on the wanted
    // strip finishes the sortie. No farming: a hop straight back down after
    // takeoff scores nothing.
    const earns = state.elapsed - lastTakeoffAt > 4;
    run.landedQuality = touchdownVs >= PLANE.smoothVs ? 'Smooth landing' : touchdownVs >= PLANE.firmVs ? 'Firm landing' : 'Hard landing';
    const bonus = !earns ? 0 : touchdownVs >= PLANE.smoothVs ? 300 : touchdownVs >= PLANE.firmVs ? 150 : 50;
    run.score += bonus;
    if (earns) message(`${run.landedQuality} +${bonus}`, 4);
    let events = EVENT_LAND;
    if (objective && (objective.id === 'land' || objective.id === 'deliver')) {
      const want = stripById(sortie.landStrip);
      if (onStrip(want) && stripAligned(want)) {
        run.objectiveIndex += 1;
        run.completed = true;
        events |= EVENT_OVER;
        message('Sortie complete!', 5);
      }
    }
    return events;
  }

  function passRings(objective, harmless) {
    const sortie = SORTIES[state.run.sortie];
    const ring = nextRing();
    if (!ring || !plane.airborne || harmless) return 0;
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dz = plane.z - ring.z;
    if (dx * dx + dy * dy + dz * dz >= RING.radius * RING.radius) return 0;
    ring.passed = true;
    run.ringsPassed += 1;
    run.score += RING.score;
    message(`Ring ${run.ringsPassed} of ${sortie.rings.length}  +${RING.score}`, 3);
    if (objective && objective.id === 'ring') run.objectiveIndex += 1;
    return EVENT_RING;
  }

  function serviceParked(dt, objective) {
    if (plane.airborne || plane.speed >= 2) {
      run.loadHold = 0;
      run.refuelHold = 0;
      return 0;
    }
    const sortie = SORTIES[state.run.sortie];
    let events = 0;
    const cargoStrip = sortie.cargoStrip ? stripById(sortie.cargoStrip) : null;
    if (cargoStrip && onStrip(cargoStrip) && objective && objective.id === 'cargo') {
      run.loadHold += dt;
      if (run.loadHold > 3) {
        run.cargo = true;
        run.objectiveIndex += 1;
        run.score += CARGO.score;
        events |= EVENT_CARGO;
        message(`Mail loaded  +${CARGO.score} — deliver it before the clock runs out!`, 5);
      }
    } else {
      run.loadHold = 0;
    }
    // Parked on any strip, the ground crew refuels and patches the airframe.
    let parked = false;
    for (let i = 0; i < STRIPS.length; i += 1) if (onStrip(STRIPS[i])) parked = true;
    if (parked && plane.fuel < PLANE.fuelMax) {
      run.refuelHold += dt;
      if (run.refuelHold > 2) {
        plane.fuel = Math.min(PLANE.fuelMax, plane.fuel + 25 * dt);
        if (plane.fuel >= PLANE.fuelMax) {
          events |= EVENT_REFUEL;
          message('Tank full — terima kasih, ground crew!', 3);
        }
      }
    } else {
      run.refuelHold = 0;
    }
    return events;
  }

  function runCargoClock(dt) {
    const sortie = SORTIES[state.run.sortie];
    // The clock runs on the delivery leg only: it starts when the mail is loaded.
    if (sortie.timeLimit && run.cargo && !run.completed && !run.failed) {
      run.timer -= dt;
      if (run.timer <= 0) {
        run.failed = true;
        run.failReason = 'Out of time — the mail missed the boat';
        return EVENT_CRASH;
      }
    }
    return 0;
  }

  function checkBounds() {
    const half = WORLD.size / 2;
    if (Math.abs(plane.x) > half || Math.abs(plane.z) > half) {
      run.failed = true;
      run.failReason = 'Flew out of the charted islands — turn back!';
      return EVENT_CRASH;
    }
    return 0;
  }

  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    const objective = currentObjective();
    const stick = steer(dt, input);
    fly(dt, input, stick);
    burnFuel(dt);
    events |= touchGround(objective);
    events |= passRings(objective, harmless);
    events |= serviceParked(dt, objective);
    events |= runCargoClock(dt);
    events |= checkBounds();
    // Expire old messages.
    while (messages.length > 0 && messages[0].until < state.elapsed) messages.shift();
    return events;
  }

  reset(0);
  return {
    state, reset, step, heightAt, place, nextRing, stripById, onStrip,
    sorties: SORTIES, currentObjective,
    setCamera(mode) { state.camera = mode; },
    setTimeOfDay(tod) { state.timeOfDay = tod; },
    setSortie(index) { reset(index); },
  };
}
