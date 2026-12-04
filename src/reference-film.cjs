'use strict';

const { readFileSync } = require('node:fs');
const { makeField } = require('./glyph-film.cjs');

const DURATION = 30;
const FLASH = 508 / 30;
const TAU = Math.PI * 2;
const clamp = v => Math.min(1, Math.max(0, v));
const mix = (a, b, v) => a + (b - a) * v;
const gauss = v => Math.exp(-v * v);
const smooth = (a, b, v) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const SOURCE = readFileSync(__filename, 'utf8').split(/\r?\n/).map(line => line.trim())
  .filter(line => /^(const|let|return|if|for) /.test(line) && line.length > 20 && line.length < 108);
const INKS = [[95,125,155], [122,152,177], [164,180,194], [189,129,73], [123,154,119]];
const ARMS = [[87,151,249], [172,113,246], [249,206,89], [244,109,197], [106,240,235]];
const SPARKS = '.:;,^*+-~';
const TRAIL = '.'.charCodeAt(0);
const SOFT_TRAIL = ':'.charCodeAt(0);
const tint = (a, b, u) => a.map((channel, i) => mix(channel, b[i], u));
const degrees = value => Math.PI * value / 180;
const ASH = [130,117,103];
const BONE = [230,213,175];
const GOLD = [247,174,83];
const COPPER = [210,115,60];
const ROSE = [179,83,124];
const WHITE = [255,249,227];
const CORE = [0.004, 0.034];
const DISTANCE_LOCK = .68;
const DISK_COLORS = [
  [0, ROSE], [.22, COPPER], [.46, GOLD], [.74, BONE], [1, WHITE],
];
const DISK_INK = Array.from({length: 256}, (_, index) => {
  const heat = index / 255;
  const stop = DISK_COLORS.findIndex(([at]) => at >= heat);
  if (stop === 0) return DISK_COLORS[0][1];
  const [from, cold] = DISK_COLORS[stop - 1];
  const [to, hot] = DISK_COLORS[stop];
  return tint(cold, hot, (heat - from) / (to - from));
});
const ARM_INK = ARMS.map(color =>
  Array.from({length:17}, (_, i) => tint(color, [249, 238, 228], .34 * i / 16)));

function rayStretch(field, x, y) {
  const xx = x ** 4, yy = y ** 4;
  if (xx + yy < 1e-8) return 1;
  return ((xx + yy) / (xx / field.halfWidth ** 4 + yy / field.halfHeight ** 4)) ** .25;
}

function curve(points, time, linear = false) {
  for (let i = 1; i < points.length; i++) {
    const [right, end] = points[i];
    if (time <= right) {
      const [left, start] = points[i - 1];
      return mix(start, end, linear ? clamp((time - left) / (right - left)) : smooth(left, right, time));
    }
  }
  return points.at(-1)[1];
}

function randomGenerator() {
  let state = 590731;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function makeParticles(field) {
  const random = randomGenerator();
  const cells = [];
  const particles = [];
  let line = '';
  for (let row = 0; row < field.rows; row++) {
    for (let col = 0; col < field.cols; col++) {
      if (!line.length) line = SOURCE[Math.floor(random() * SOURCE.length)] + '   ';
      const char = line.charCodeAt(0);
      line = line.slice(1);
      const seed = random();
      const index = row * field.cols + col;
      const x = field.xs[col];
      const y = field.ys[row];
      const r = Math.hypot(x - CORE[0], y - CORE[1]);
      const angle = Math.atan2(y - CORE[1], x - CORE[0]);
      const spark = SPARKS.charCodeAt(Math.floor(random() * SPARKS.length));
      const trace = random();
      const ink = char >= 48 && char <= 57 ? INKS[3] :
        row % 11 === 10 ? INKS[4] : INKS[Math.floor(seed * 3)];
      const p = {
        index, x, y, r, angle, char, seed, ink, spark, trace,
        scatterX: (random() - .5) * .47, scatterY: (random() - .5) * .62,
        delay: .16 + 1.16 * random() ** .51, phase: random() * TAU,
        band: random(), orbit: random() * TAU, speed: random(), grain: random(),
        arm: Math.floor(random() * ARMS.length),
      };
      const extra = Math.max(0, p.r - 1);
      const arrival = p.r - extra + .56 * extra / (1 + .83 * extra);
      p.capture = 2.36 + arrival * 3.1 + .12 * Math.sin(p.angle * 6.0 + p.r * 4) + .24 * p.seed;
      p.join = Math.max(5.02 + .94 * arrival + .25 * p.speed, p.capture + .38);
      p.stretch = rayStretch(field, x - CORE[0], y - CORE[1]);
      p.sceneRadius = p.r <= DISTANCE_LOCK ? p.r : DISTANCE_LOCK + (p.r - DISTANCE_LOCK) / p.stretch;
      p.orbitRadius = .18 + .96 * p.band ** .86;
      p.omega = 1.03 + .92 / (.29 + p.orbitRadius);
      const entryAngle = p.angle + 2.43 * Math.max(.51, 1.08 - .32 * p.r);
      p.winding = TAU * Math.round((p.orbit + p.join * p.omega - entryAngle) / TAU);
      p.launch = FLASH + .027 + .31 * p.speed ** 2;
      cells.push(p);
      if (char !== 32) particles.push(p);
    }
  }
  return { cells, particles };
}

const PUPIL = [
  [0,0], [67 / 30,0], [76 / 30,.024], [80 / 30,.055], [90 / 30,.091],
  [110 / 30,.097], [145 / 30,.097], [170 / 30,.097], [190 / 30,.109], [205 / 30,.121],
  [220 / 30,.121], [240 / 30,.139], [260 / 30,.151], [280 / 30,.175], [300 / 30,.187],
  [325 / 30,.211], [350 / 30,.229], [370 / 30,.241], [395 / 30,.259], [420 / 30,.289],
  [435 / 30,.307], [450 / 30,.337], [460 / 30,.325], [470 / 30,.379], [475 / 30,.355],
  [485 / 30,.349], [490 / 30,.397], [495 / 30,.381], [497 / 30,.393], [499 / 30,.359],
  [500 / 30,.305], [501 / 30,.259], [502 / 30,.203], [503 / 30,.139], [504 / 30,.089],
  [505 / 30,.041], [506 / 30,0],
  [FLASH,0],
];
const WAVE = [
  [1.98,0], [2.10,.28], [2.26,.41], [2.58,.69], [2.91,.99],
  [3.50,1.29], [4.51,1.56],
];
const DISK_WIDTH = [[4.6,.68], [6.6,.97], [7.55,1.08], [9.9,1.11], [12.2,1.02], [13.75,.88], [15.63,.55], [16.5,.42]];
const DISK_SPREAD = [[4.45,.92], [6.0,.91], [7.43,.34], [9.7,.355], [12.3,.40], [14.3,.37]];
const DISK_MASS = [[3.84,0], [4.28,.22], [5.2,.68], [6.2,1.24], [7.2,1.28], [9,1.18], [11.75,1.0], [13.6,.55], [15.03,.23], [15.95,.019], [16.56,0]];
const RING = [[2.45,0], [3.27,.08], [5.5,.36], [8.0,.92], [11.7,.88], [13.3,.68], [14.5,.83], [15.10,.92], [16.30,.62], [16.65,.45], [16.89,0]];

function diskState(time, field) {
  const extension = field.halfWidth - 1;
  const area = field.halfWidth * field.halfHeight;
  return {
    time,
    pupil: curve(PUPIL, time),
    width: curve(DISK_WIDTH, time) * (1 + .29 * extension / (1 + .46 * extension)),
    dilution: 1 / area ** .42,
    spread: curve(DISK_SPREAD, time),
    mass: curve(DISK_MASS, time),
    tilt: -.028 * smooth(5.5, 10.2, time),
    arch: smooth(5.3, 7.76, time) * (1 - smooth(12.0, 14.7, time)),
    drain: smooth(11.71, 15.20, time),
    orbitAge: Math.max(0, time - 6.15),
  };
}

function fallingGlyph(p, state) {
  const { time, pupil, width, spread, arch, tilt, orbitAge } = state;
  const settle = smooth(p.delay + .10, p.delay + .42, time);
  const drift = 1 - settle;
  const curl = .31 * Math.sin(settle * Math.PI) * Math.sin(p.phase);
  const catchUp = smooth(p.capture, p.capture + .94 + .18 * p.band, time);
  const join = smooth(p.join, p.join + 1.08 + .24 * p.seed, time);
  let x, y, turn;
  let wave = 0;
  let r = p.orbitRadius;
  if (join > .001) {
    // A continuous radial drift and increasing angular velocity carry the glyph in.
    const sink = (.11 + .13 * (1 - p.band)) * smooth(6.85, 15.32, time);
    r -= sink * (.56 + .44 * p.grain);
    r += .025 * Math.sin(p.orbit + time * (1.8 + .28 * p.speed));
    turn = p.orbit + time * p.omega + .058 * orbitAge ** 2 * (1.13 - p.band);
    wave = Math.sin(turn);
    x = width * r * Math.cos(turn);
    y = wave * (spread * r) + .22 * Math.min(0, wave) * arch + tilt * x;
    if (join >= .999) return { x, y, r, wave, join, catchUp, settle };
  }

  const angle = p.angle + catchUp * (.46 + 1.97 * catchUp) * Math.max(.51, 1.08 - .32 * p.r);
  const distance = Math.max(pupil + .018, p.r * (1 - .58 * catchUp ** 1.46));
  const ripple = .036 * catchUp * Math.sin(p.phase + time * 4.15);
  const fromX = (distance + ripple) * Math.cos(angle) + drift * (p.scatterX - curl * p.scatterY);
  const fromY = (distance + ripple) * Math.sin(angle) + drift * (p.scatterY + curl * p.scatterX);
  if (join <= .001) return { x: fromX, y: fromY, r, wave, join, catchUp, settle };

  // Blend in polar coordinates so the transfer follows the flow around the pupil.
  const projection = Math.atan2(y, x) - turn;
  const orbitAngle = turn + Math.atan2(Math.sin(projection), Math.cos(projection)) - p.winding;
  const at = mix(angle, orbitAngle, join);
  const reach = mix(Math.hypot(fromX, fromY), Math.hypot(x, y), join);
  return { x: reach * Math.cos(at), y: reach * Math.sin(at), r, wave, join, catchUp, settle };
}

function putTrail(field, head, previous, color, light, limit, key, maxSpan) {
  const distance = Math.hypot(head.x - previous.x, head.y - previous.y);
  if (distance < field.cellWidth * .575 || distance > maxSpan || Math.hypot(previous.x, previous.y) < limit) return;
  field.deposit(CORE[0] + previous.x, CORE[1] + previous.y, color, light, key, true);
}

function drawInfall(field, particles, state) {
  const { time, pupil, mass, drain } = state;
  const wave = curve(WAVE, time);
  const waveOpacity = smooth(1.98, 2.2, time) * (1 - smooth(2.54, 3.68, time));
  const release = 1 - smooth(5.4, 8.02, time);
  const warm = smooth(3.45, 6.08, time);
  const traceNear = time < 1.6 ? null : diskState(time - .044, field);
  const traceFar = time < 2.5 ? null : diskState(time - .098, field);
  for (const p of particles) {
    const appear = smooth(p.delay - .12, p.delay + .15, time);
    if (appear < .04) continue;
    const point = fallingGlyph(p, state);
    const { x, y, r, join, wave: depth, catchUp } = point;
    const original = (.42 + p.seed * .64) * appear * release;
    if (waveOpacity > .01 && p.r > pupil) {
      const pulse = gauss((p.sceneRadius - wave + Math.sin(p.angle * 5) * .026) / .111);
      field.write(p.index, BONE, pulse * waveOpacity * (.46 + .93 * p.grain), p.char);
    }
    if (point.settle >= .999 && catchUp < .001 && join < .001 && p.r > pupil) {
      field.write(p.index, p.ink, original, p.char);
      continue;
    }
    const distance = Math.hypot(x, y);
    if (distance <= pupil + .009) continue;

    const ember = p.trace > .54 ? BONE : ASH;
    const fallingInk = catchUp > .015 ? tint(p.ink, tint(ember, COPPER, warm), catchUp) : p.ink;
    const orbitInk = diskInk(1.08 - r * 1.14 + .19 * depth, true);
    const color = join < .001 ? fallingInk : join > .999 ? orbitInk : tint(fallingInk, orbitInk, join);
    const approach = smooth(pupil + .009, pupil + .065, distance);
    const streak = Math.atan2(y / state.spread, x / state.width);
    const bunch = .86 + .14 * Math.sin(streak * 4 - time * 7.2 + r * 9);
    const vein = bunch * (.79 + .21 * Math.sin(p.phase + time * (2.7 + p.speed) - r * 12));
    const edge = frontBand(r) * (1 - smooth(.86, 1.15, r));
    const darkening = mix(1, .11 + .89 * gauss((x + .31) / .25), drain);
    const near = mix(.72, 1.16, smooth(-.38, .50, depth));
    const onOrbit = mass * state.dilution * (.29 + .65 * p.seed) * edge * darkening * near * vein;
    const weight = mix(original * (1 - .19 * catchUp), onOrbit, join) * approach;
    if (weight < .016) continue;
    field.deposit(CORE[0] + x, CORE[1] + y, color, weight, p.char, true);
    if (p.trace < .86 || weight < .21 || !traceNear || !(join > .04 || catchUp > .24)) continue;
    putTrail(field, point, fallingGlyph(p, traceNear), color, weight * .32, pupil, SOFT_TRAIL, .23);
    if (p.trace > .95 && traceFar) {
      putTrail(field, point, fallingGlyph(p, traceFar), color, weight * .14, pupil, TRAIL, .32);
    }
  }
}

function frontBand(r) {
  return (1 - .98 * gauss((r - .61) / .054)) * (1 - .99 * gauss((r - .862) / .053));
}

function diskInk(heat, beyond) {
  const level = beyond ? heat : Math.max(.23, heat);
  return DISK_INK[Math.round(255 * clamp(level))];
}

function feederPoint(p, progress, reach, inlet, horizontal, time) {
  const side = Math.sign(horizontal ? p.x : p.y);
  const u = progress ** 1.59;
  const radial = mix(reach * (1.04 + .055 * p.grain), inlet, u);
  const curl = mix(.49 + .23 * Math.sin(p.phase + side), .19, u);
  const spread = (.19 + .31 * (1 - u)) * (p.speed - .5);
  const across = side * (curl + spread) + .062 * Math.sin(u * 6.4 + p.phase + time * .71);
  return horizontal ? {x:side * radial, y:across} : {x:-across, y:side * radial};
}

function drawFeeders(field, particles, state) {
  const { time, pupil, width } = state;
  const horizontal = field.halfWidth >= field.halfHeight;
  const reach = horizontal ? field.halfWidth : field.halfHeight;
  const opacity = smooth(1.02, 1.46, reach) *
    smooth(5.9, 7.15, time) * (1 - smooth(11.9, 14.5, time));
  if (opacity < .014) return;
  const inlet = horizontal ? width * .85 : .49;
  for (const p of particles) {
    if (p.trace < .81 || Math.abs(horizontal ? p.x : p.y) < .83) continue;
    const speed = .175 + .11 * p.speed;
    const phase = p.band + (time - 5.8) * speed;
    const u = phase - Math.floor(phase);
    const weight = opacity * (.21 + .52 * p.seed) *
      smooth(.012, .13, u) * (1 - smooth(.81, 1, u));
    if (weight < .022) continue;
    const point = feederPoint(p, u, reach, inlet, horizontal, time);
    const ink = u > .54 ? tint(p.ink, diskInk(.32 + .28 * u, true), smooth(.54, .98, u)) : p.ink;
    field.deposit(CORE[0] + point.x, CORE[1] + point.y, ink, weight, p.char, true);
    if (p.trace > .93 && weight > .20 && u > .1) {
      const previous = feederPoint(p, u - speed * .085, reach, inlet, horizontal, time - .085);
      putTrail(field, point, previous, ink, weight * .38, pupil, TRAIL, .34);
    }
  }
}

function drawDisk(field, cells, particles, state) {
  const { time, pupil, width, spread, mass, tilt, arch, drain: swept } = state;
  const ring = curve(RING, time);
  const airborne = smooth(4.94, 6.55, time) * (1 - smooth(7.45, 11.15, time));
  if (time < 15.95) drawInfall(field, particles, state);
  drawFeeders(field, particles, state);
  for (const p of cells) {
    const x = p.x - CORE[0], y = p.y - CORE[1];
    if (p.r > pupil && ring > 0 && pupil > .027) {
      const rim = gauss((p.r - pupil - .007) / Math.max(.010, field.cellWidth * (.59 + .23 * Math.abs(Math.sin(p.angle)))));
      const flicker = .86 + .14 * Math.cos(p.angle * 10.0 - time * 3.2);
      if (rim > .027) {
        const ink = Math.cos(p.angle + .41) < -.40 && p.grain > .43 ? WHITE : BONE;
        field.write(p.index, ink, rim * ring * (flicker + p.grain * .34) * 1.82, p.seed > .62 ? p.char : p.spark);
      }
    }
    if (mass < .008 || p.r < pupil + .016) continue;
    const u = x / width, v = (y - tilt * x) / spread;
    const r = Math.hypot(u, v);
    const angle = Math.atan2(v, u);
    const shear = angle * 2 - time * (1.69 - .74 * r);
    const streak = .67 + .33 * Math.sin(r * 34 + shear * 2.3);
    const grain = (.11 + 1.19 * p.grain) * (.59 + .41 * streak);
    const left = 1.0 - .29 * Math.cos(angle);
    const residue = mix(1, .12 + 1.0 * gauss((x + .34) / .30), swept);
    const radial = (1 - smooth(.69, 1.12, r)) * smooth(pupil, pupil + .12, p.r);
    const rim = 1.00 - .64 * smooth(pupil + .05, pupil + .76, p.r);
    const flattened = smooth(6.40, 7.88, time);
    const band = mix(1, frontBand(r + .018 * Math.sin(shear)), flattened);
    const above = y < 0 ? .85 : 1;
    const coverage = radial * (.34 + .77 * rim) * band * above;
    const crest = .19 + .43 * gauss((u + .058) / .44);
    const highArc = gauss((y + crest) / (.050 + p.grain * .051));
    const lowerArc = gauss((y - .62 * Math.sqrt(Math.max(0, 1 - (u / 1.06) ** 2))) / .077);
    const glow = arch * (highArc + .58 * lowerArc) * (1 - smooth(.62, 1.13, Math.abs(u)));
    if (airborne > .03 && p.grain > .61) {
      const drifting = (.23 + .38 * Math.sin(p.phase + time * 3.5) ** 2) * airborne;
      const diagonal = x * .85 + y * .65;
      const color = gauss((diagonal + .91) / .36) > p.seed ? ROSE : INKS[1];
      const px = p.x + .052 * Math.cos(p.phase + time * .94);
      const py = p.y + .046 * Math.sin(p.orbit + time * .72);
      if (Math.hypot(px - CORE[0], py - CORE[1]) > pupil) {
        field.deposit(px, py, color, drifting * (1 - .62 * radial), p.char, true);
      }
    }
    const heat = 1.13 - r * 1.02 + (left - 1) * .35 + (p.grain - .5) * .30;
    const light = mass * coverage * left * grain * residue * 1.03;
    if (light > .025) {
      field.write(p.index, diskInk(heat, r > .84), light, p.trace > .81 ? p.char : p.spark);
    }
    if (glow > .021) field.write(p.index, p.seed > .47 ? ROSE : COPPER, glow * .80 * grain, p.trace < .45 ? p.spark : p.char);
  }
}

// Angles of the blue lane at 74% of the viewport radius, unwrapped over time.
const SPIRAL_ANGLE = [
  [FLASH,0],
  [519 / 30,-14.4], [527 / 30,-24.7], [543 / 30,-40.4], [559 / 30,-52.2], [575 / 30,-66.7],
  [591 / 30,-85], [607 / 30,-105.6], [623 / 30,-133.1], [639 / 30,-174.3], [655 / 30,-222.7],
  [671 / 30,-277], [687 / 30,-332.6], [703 / 30,-385.7], [719 / 30,-424.4], [735 / 30,-455.3],
  [751 / 30,-482.3], [767 / 30,-520], [783 / 30,-557.2], [799 / 30,-586.4], [815 / 30,-620.2],
  [827 / 30,-651.3],
];
const SPIRAL_INSIDE = [[FLASH,.0], [17.53,.07], [18.4,.30], [19.45,.57], [21.05,.56], [22.39,.50], [23.25,.28], [24.06,.105], [24.69,.116], [25.6,.154], [27.78,.301]];
const SPIRAL_OUTSIDE = [[FLASH,.12], [17.30,.87], [17.62,1.54], [23.7,1.54], [26.1,1.42], [27.6,1.37], [27.86,1.29], [28.11,.61], [28.35,.32]];
const SPIRAL_COIL = [
  [FLASH,-1.82],
  [519 / 30,-1.159], [527 / 30,-1.208], [543 / 30,-1.371], [559 / 30,-1.596], [575 / 30,-1.959],
  [591 / 30,-1.836], [607 / 30,-1.531], [623 / 30,-1.239], [639 / 30,-.826], [655 / 30,.01],
  [671 / 30,.731], [687 / 30,2.024], [703 / 30,2.972], [719 / 30,2.747], [735 / 30,2.023],
  [751 / 30,1.708], [767 / 30,1.257], [783 / 30,.82], [799 / 30,.619], [815 / 30,.622],
  [827 / 30,.602],
];
const SPIRAL_MASS = [[FLASH,0], [17.14,.21], [17.46,.89], [17.77,1.08], [19.16,.80], [20.85,.54], [23.65,.72], [24.17,1.00], [25.5,.63], [26.22,.32], [27.55,.20], [28.03,0]];
const RETURN = [[20.3,0], [20.79,.069], [22.53,.087], [24.07,.105], [25.51,.166], [26.67,.245], [27.77,.311], [28.33,.278], [28.70,.080], [28.90,.012]];
const RETURN_LIGHT = [[20.37,0], [21.02,.36], [23.65,.43], [24.5,.29], [26.12,.63], [27.9,.58], [28.45,.46], [28.84,.05], [29.01,0]];

function spiralState(time) {
  return {
    time, outer: curve(SPIRAL_OUTSIDE, time), inner: curve(SPIRAL_INSIDE, time),
    rotation: degrees(curve(SPIRAL_ANGLE, time, true)),
    coil: curve(SPIRAL_COIL, time, true),
    mass: curve(SPIRAL_MASS, time),
    ring: curve(RETURN, time),
  };
}

// Integral of a smooth change in speed. Each band can reverse without a jump in position.
function integratedRamp(time, edge, duration) {
  const x = clamp((time - edge) / duration);
  return duration * (x ** 3 - x ** 4 * .5) + Math.max(0, time - edge - duration);
}

function flyingGlyph(p, state, field) {
  const { time, outer, inner, rotation, coil } = state;
  const age = Math.max(0, time - p.launch);
  const reversal = 22.05 + .43 * p.band + .22 * p.speed;
  const drift = .066 * age - .21 * integratedRamp(time, reversal, .78);
  const reach = .035 + .94 * p.band + drift * (.76 + .35 * p.speed);
  const open = smooth(0, .67 + p.band * .27, age);
  const lane = inner + (outer - inner) * Math.max(0, reach) ** .87;
  const eject = .025 + (2.31 + 1.37 * p.band) * age / (1 + 1.65 * age);
  const r = mix(eject, lane, open);
  const meander = (.17 + .20 * r) * Math.sin(p.phase + age * (1.18 + .51 * p.speed));
  const scatter = (p.grain - .5) * (.47 + .26 * r) + meander * .50;
  const angle = p.arm * TAU / ARMS.length + rotation + coil * Math.log(.26 + r) + scatter;
  const x = Math.cos(angle), y = Math.sin(angle);
  const dist = r + Math.max(0, r - DISTANCE_LOCK) * (rayStretch(field, x, y) - 1);
  return { x: dist * x, y: dist * y, r, reach, age, open };
}

function drawSpiral(field, cells, particles, state) {
  const { time, inner, outer, rotation, coil, mass, ring } = state;
  const ringLight = curve(RETURN_LIGHT, time);
  const opening = smooth(FLASH, 17.67, time);
  const flash = 4.1 * gauss((time - 16.993) / .106);
  const flashWash = 1.07 * gauss((time - 16.976) / .085) + .33 * gauss((time - 17.09) / .15);
  const blast = (time - FLASH) * 3.79 + .035;
  const dust = .11 * smooth(16.82, FLASH, time) * (1 - smooth(28.05, 29.2, time));
  const wake = .40 * gauss((time - 17.23) / .145);
  const slice = TAU / ARMS.length;
  const arcWidth = .295 + .088 * gauss((time - 17.76) / .63) + .043 * gauss((time - 24.04) / .63);
  for (const p of cells) {
    const r = p.sceneRadius;
    const { angle } = p;
    const spokes = .86 + .14 * Math.cos(angle * 8 + Math.sin(angle * 3) * 2);
    const rays = 1 - .62 * gauss(Math.sin(angle * 5.5 + r * 2.06) / .105);
    const point = flash * gauss(r / ((.121 + opening * .57) * spokes));
    const glow = flashWash * gauss(r / .65) * rays;
    const shock = wake * gauss((r - blast) / .043);
    if (glow + point + shock > .016) {
      const key = point > .78 ? '#%@'.charCodeAt(Math.floor(p.trace * 3)) :
        p.trace < .36 ? p.spark : p.char;
      field.write(p.index, WHITE, (glow + point + shock) * (.68 + p.trace * .74), key);
    }
    if (p.r < ring - .005) continue;
    if (ringLight > .003) {
      const limb = gauss((p.r - ring) / Math.max(.009, field.cellWidth * .63));
      if (limb > .032) field.write(p.index, BONE, limb * ringLight * (.62 + p.grain) * 1.86, p.spark);
    }
    if (dust > .006 && p.seed > .988) field.write(p.index, INKS[1], dust * p.grain, p.char);
    if (mass < .005 || r < inner - .029 || r > outer + .05) continue;
    const turn = angle - rotation - coil * Math.log(.26 + r);
    const branch = Math.round(turn / slice);
    const offset = turn - branch * slice;
    const arm = (branch % ARMS.length + ARMS.length) % ARMS.length;
    const fray = .095 * Math.sin(r * 37.0 + time * 3.7 + arm) + (p.grain - .5) * .22;
    const shape = gauss((offset + fray) / arcWidth);
    const envelope = smooth(inner - .09, inner + .16, r) * (1 - smooth(outer * .81, outer, r));
    const flow = .83 + .17 * Math.sin(r * 22.0 - time * 4.1 + arm * 1.47);
    const brightness = mass * envelope * shape * (.08 + 1.24 * p.seed ** .82) * flow;
    if (brightness > .035) {
      const crest = shape ** 3 * (1 - smooth(.59, 1.23, r)) * (.63 + .37 * flow);
      const ink = ARM_INK[arm][Math.round(crest * 16)];
      field.write(p.index, ink, brightness, p.trace < .63 ? p.spark : p.char);
    }
  }
  const burst = 1 - smooth(17.39, 17.83, time);
  if (mass < .015 && burst < .01) return;
  const dilution = 1 / (field.halfWidth * field.halfHeight) ** .27;
  const traceNear = spiralState(Math.max(FLASH, time - .046));
  const traceFar = spiralState(Math.max(FLASH, time - .105));
  for (const p of particles) {
    if (p.seed < .49 || time <= p.launch) continue;
    const point = flyingGlyph(p, state, field);
    const { x, y, age, open, reach, r } = point;
    if (r < ring + .017 || r > outer + .16 || reach > 1.08 || reach <= -.035) continue;
    const out = smooth(0, .065, age) * (1 - smooth(.28, .79, age));
    const alive = smooth(-.01, .13, reach) * (1 - smooth(.83, 1.08, reach));
    const light = dilution * (mass * open * alive + .81 * burst * out * (1 - open)) * (.39 + .62 * p.speed);
    if (light < .023) continue;
    const ink = burst > .025 ? tint(ARMS[p.arm], WHITE, burst * .70 * (1 - open)) : ARMS[p.arm];
    field.deposit(CORE[0] + x, CORE[1] + y, ink, light, p.char, true);
    if (p.trace > .81 && light > .20) {
      putTrail(field, point, flyingGlyph(p, traceNear, field), ink, light * .29, ring, SOFT_TRAIL, .25);
      if (p.trace > .94) {
        putTrail(field, point, flyingGlyph(p, traceFar, field), ink, light * .13, ring, TRAIL, .35);
      }
    }
  }
}

function createReferenceFilm() {
  let field, source;
  return (time, cols, rows, style) => {
    if (!field || cols !== field.cols || rows !== field.rows) {
      field = makeField(cols, rows);
      source = makeParticles(field);
    }
    field.clear();
    let hole = 0;
    if (time < FLASH) {
      const state = diskState(time, field);
      hole = state.pupil;
      drawDisk(field, source.cells, source.particles, state);
      if (time > 16.75) {
        const weight = curve([[16.75,0],[16.87,.26],[FLASH,1.32]], time);
        for (const p of source.cells) {
          if (p.r > .28) continue;
          field.write(p.index, BONE, weight * gauss(p.r / .079), p.char);
        }
      }
    } else if (time < 29.05) {
      const state = spiralState(time);
      hole = state.ring;
      drawSpiral(field, source.cells, source.particles, state);
    }
    const frame = field.finish(style, 2.22);
    if (hole > .026) {
      for (const p of source.cells) {
        if (p.r < hole - .006) frame.chars[p.index] = 32;
      }
    }
    return frame;
  };
}

module.exports = { createReferenceFilm, DURATION, FLASH };
