'use strict';

const { emitKeypressEvents } = require('node:readline');
const { parseArgs } = require('node:util');
const { DURATION: LEGACY_END } = require('./film.cjs');
const { createGlyphFilm } = require('./glyph-film.cjs');
const { createReferenceFilm, DURATION, FLASH } = require('./reference-film.cjs');

const ESC = '\x1b[';
const RESET = ESC + '0m';
const BACKGROUND_RGB = [17, 18, 24];
const BACKGROUND = ESC + '48;2;' + BACKGROUND_RGB.join(';') + 'm';
const FOREGROUND = ESC + '38;2;152;165;181m';
const PLANET_START = 28.4;
const PLANET_DURATION = LEGACY_END - PLANET_START;
const CUES = [0, 67 / 30, 226 / 30, FLASH, 712 / 30];
const inks = new Map();
const help = `Из пыли

node src/terminal.cjs
node src/terminal.cjs --planets
node src/terminal.cjs --frame 16.933333333

  --planets   Сборка и вращение планет
  --start     Начать с указанной секунды
  --frame     Вывести один кадр
  --fps       Частота вывода от 5 до 30
  --dots      Тонкие ASCII-знаки
  --mono      Вывод без цвета

Пробел — пауза, ←/→ — шаг, 1–5 — моменты, P — планеты,
G — символы, T — отметка кадра, R — заново, Q — выход.
`;

function bound(value, max) {
  return Math.min(max, Math.max(0, value));
}

function readNumber(raw, option, min, max) {
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${option} принимает число от ${min} до ${max}.`);
  }
  return value;
}

function settings() {
  const { values } = parseArgs({ options: {
    planets: { type: 'boolean' },
    mono: { type: 'boolean' },
    dots: { type: 'boolean' },
    ascii: { type: 'boolean' },
    'no-code': { type: 'boolean' },
    start: { type: 'string', default: '0' },
    frame: { type: 'string' },
    fps: { type: 'string', default: '30' },
    help: { type: 'boolean', short: 'h' },
  } });
  const duration = DURATION;
  if (values.ascii && values.dots) throw new Error('Выберите --ascii или --dots.');
  return {
    ...values,
    frame: values.frame === undefined ? undefined : readNumber(values.frame, '--frame', 0, duration),
    start: readNumber(values.start, '--start', 0, duration),
    fps: readNumber(values.fps, '--fps', 5, 30),
    style: values.dots ? 'fine' : 'source',
    mono: values.mono || Object.hasOwn(process.env, 'NO_COLOR'),
  };
}

function getViewport(stream, showTime) {
  const width = stream.columns || 116;
  const height = stream.rows || 36;
  if (width < 32 || height < 13) return null;
  return { cols: width, rows: height - (showTime ? 2 : 0) };
}

function ink(rgb, offset) {
  const r = rgb[offset] & 252;
  const g = rgb[offset + 1] & 252;
  const b = rgb[offset + 2] & 252;
  const index = r * 65536 + g * 256 + b;
  if (!inks.has(index)) inks.set(index, ESC + '38;2;' + r + ';' + g + ';' + b + 'm');
  return inks.get(index);
}

function drawRows(view, frame, mono, live, glow, previous, repaint) {
  const lines = [];
  let previousInk;
  let previousBackground = BACKGROUND;
  for (let row = 0; row < view.rows; row++) {
    let first = 0, last = view.cols - 1;
    if (live) {
      const offset = row * view.cols;
      const changed = col => {
        const i = offset + col;
        const char = frame.chars[i];
        if (char !== previous.chars[i]) return true;
        if (char === 32 || mono) return false;
        const k = i * 3;
        return repaint || (((frame.rgb[k] ^ previous.rgb[k]) |
          (frame.rgb[k + 1] ^ previous.rgb[k + 1]) |
          (frame.rgb[k + 2] ^ previous.rgb[k + 2])) & 252) !== 0;
      };
      while (first <= last && !changed(first)) first++;
      if (first > last) continue;
      while (last > first && !changed(last)) last--;
    }
    let line = live ? ESC + (row + 1) + ';' + (first + 1) + 'H' : '';
    for (let col = first; col <= last; col++) {
      const index = row * view.cols + col;
      const char = frame.chars[index];
      if (char !== 32 && !mono) {
        const paint = ink(frame.rgb, index * 3);
        if (paint !== previousInk) {
          line += paint;
          previousInk = paint;
        }
      }
      if (glow) {
        const off = index * 3;
        const r = char === 32 ? 0 : frame.rgb[off];
        const g = char === 32 ? 0 : frame.rgb[off + 1];
        const b = char === 32 ? 0 : frame.rgb[off + 2];
        const level = Math.max(0, Math.max(r, g, b) - 100) * glow / 155;
        const fill = level >= 3 ? ESC + '48;2;' + (BACKGROUND_RGB[0] + (r * level / 255 & ~3)) + ';' +
          (BACKGROUND_RGB[1] + (g * level / 255 & ~3)) + ';' +
          (BACKGROUND_RGB[2] + (b * level / 255 & ~3)) + 'm' : BACKGROUND;
        if (fill !== previousBackground) {
          line += fill;
          previousBackground = fill;
        }
      }
      line += String.fromCharCode(char);
    }
    if (!live) {
      previousBackground = BACKGROUND;
      previousInk = undefined;
    }
    lines.push(line);
  }
  return live ? lines.join('') : lines.join(mono ? '\n' : RESET + '\n' + BACKGROUND);
}

function play(options) {
  const stdout = process.stdout;
  const stdin = process.stdin;
  const main = createReferenceFilm();
  const epilogue = createGlyphFilm();
  const clock = () => performance.now() / 1000;
  const live = options.frame === undefined;
  let planets = Boolean(options.planets);
  let elapsed = options.frame ?? options.start;
  let anchor = clock();
  let paused = false;
  let showTime = false;
  let stopped = false;
  let previousDraw;
  let displayed;
  let previousGlow = 0;
  let timer;
  let dirty = true;

  function position() {
    const time = elapsed + (paused ? 0 : clock() - anchor);
    return planets ? time : time % DURATION;
  }

  function seek(time) {
    elapsed = planets ? Math.max(0, time) : bound(time, DURATION - 1 / 30);
    anchor = clock();
    dirty = true;
  }

  function draw(time) {
    const view = getViewport(stdout, showTime);
    const bg = options.mono ? '' : BACKGROUND;
    if (!view) {
      if (previousDraw !== 'small') {
        stdout.write(bg + ESC + '2J' + ESC + 'H' + 'Увеличьте терминал до 32×13. Q — выход.');
      }
      previousDraw = 'small';
      return;
    }
    const index = Math.min(899, Math.floor(time * 30 + 1e-6));
    const dimensions = `${view.cols},${view.rows}`;
    const key = planets ? dimensions + ',p,' + Math.floor(time * 30) : dimensions + ',' + index;
    if (live && key === previousDraw && !dirty) return;
    const clear = dirty || !previousDraw?.startsWith(dimensions + ',');
    previousDraw = key;
    dirty = false;
    const animation = planets ? epilogue(time + PLANET_START, view.cols, view.rows, options.style) :
      main(index / 30, view.cols, view.rows, options.style);
    const glow = !options.mono && !planets && index >= 508 && index <= 517 ?
      Math.round(46 * Math.exp(-(((index - 510) / 4.1) ** 2))) : 0;
    if (live && clear) {
      const size = view.cols * view.rows;
      displayed = { chars: new Uint8Array(size).fill(32), rgb: new Uint8Array(size * 3) };
    }
    const lines = drawRows(view, animation, options.mono, live, glow, displayed, glow !== previousGlow);
    if (!live) {
      stdout.write(bg + lines + (options.mono ? '' : RESET) + '\n');
      return;
    }
    let extra = '';
    if (showTime) {
      const label = planets ? 'ПЛАНЕТЫ   ' + (time >= PLANET_DURATION ? '◌   ' : '') + time.toFixed(2) :
        'frame ' + String(index).padStart(3, '0') + '  ' + (index / 30).toFixed(3) + 's';
      extra = ESC + (view.rows + 2) + ';1H' + bg + ESC + 'K' +
        (options.mono ? '' : FOREGROUND) + label + (paused ? '   II' : '');
    }
    displayed.chars.set(animation.chars);
    displayed.rgb.set(animation.rgb);
    previousGlow = glow;
    if (clear || lines || extra) stdout.write(bg + (clear ? ESC + '2J' : '') + lines + extra);
  }

  function restore() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (stdin.isTTY) stdin.setRawMode(false);
    stdin.pause();
    if (!stdout.destroyed) stdout.write(RESET + ESC + '?7h' + ESC + '?25h' + ESC + '?1049l');
  }

  function handle(input, key) {
    const name = key.name;
    if (name === 'q' || name === 'escape' || (key.ctrl && name === 'c')) return restore();
    if (name === 'space') {
      seek(position());
      paused = !paused;
    } else if (name === 'left' || name === 'right') {
      const step = paused ? 1 / 30 : 1;
      seek(position() + (name === 'left' ? -step : step));
    } else if (input && /^[1-5]$/.test(input)) {
      planets = false;
      seek(CUES[Number(input) - 1]);
    } else if (name === 'p') {
      planets = !planets;
      seek(0);
    } else if (name === 'g') {
      options.style = options.style === 'source' ? 'fine' : 'source';
      dirty = true;
    } else if (name === 't') {
      showTime = !showTime;
      dirty = true;
    } else if (name === 'r') {
      paused = false;
      seek(0);
    }
    if (!stopped && !stdout.writableNeedDrain) draw(position());
  }

  if (!live) {
    draw(elapsed);
    return;
  }
  stdout.write(ESC + '?1049h' + ESC + '?7l' + ESC + '?25l');
  process.once('exit', restore);
  process.once('SIGINT', restore);
  process.once('SIGTERM', restore);
  stdout.on('error', error => {
    restore();
    if (error.code !== 'EPIPE') {
      process.stderr.write(error.message + '\n');
      process.exitCode = 1;
    }
  });
  stdin.setRawMode(true);
  emitKeypressEvents(stdin);
  stdin.on('keypress', (input, key = {}) => handle(input, key));
  stdin.resume();
  draw(elapsed);
  timer = setInterval(() => {
    if (stdout.writableNeedDrain) return;
    try {
      draw(position());
    } catch (error) {
      restore();
      process.stderr.write(error.message + '\n');
      process.exitCode = 1;
    }
  }, 1000 / options.fps);
}

try {
  const options = settings();
  if (options.help) {
    process.stdout.write(help);
  } else if (options.frame === undefined && (!process.stdout.isTTY || !process.stdin.isTTY)) {
    throw new Error('Откройте терминал или используйте --frame 7.5 для одного кадра.');
  } else {
    play(options);
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
