// Export glyphs from the upstream renderer instead of copying each animal's geometry.
import { registerHooks } from 'node:module';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [upstream, pondSource, ...dimensions] = process.argv.slice(2);
const [width, height, frames, extraFrames, timestep] = dimensions.map(Number);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !extname(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const source = pathToFileURL(`${resolve(upstream, 'src')}/`);
const load = (path) => import(new URL(path, source));
const { Flock } = await load('flock.ts');
const { AsciiRenderer } = await load('renderer.ts');

let seed = 1771;
Math.random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const noOp = () => {};
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      setTransform: noOp, fillRect: noOp, beginPath: noOp, moveTo: noOp, lineTo: noOp, stroke: noOp,
    }),
  }),
};

async function sampleJellyfish() {
  const { jellyfish: animal } = await load('animals/jellyfish.ts');
  const tuning = {
    ...animal.defaults, direction: 145, size: 1.55, speed: 1.9,
    farthest: 0.65, fog: 0, grid: 0, trail: 0, detail: 0.5,
  };
  const starts = [[338, 182], [232, 248], [404, 122], [455, 269]];
  const flock = new Flock(animal, tuning, starts.length);
  flock.resize(width, height);
  flock.creatures.forEach((creature, index) => {
    [creature.x, creature.y] = starts[index];
    animal.enter?.(creature, flock);
  });

  let cells;
  let fill;
  const context = {
    setTransform: noOp,
    drawImage: noOp,
    fillRect() {
      fill = this.fillStyle;
    },
    fillText(glyph, x, y) {
      const [red, green, blue] = (fill ?? this.fillStyle).match(/\d+/g).map(Number);
      const color = fill
        ? [Math.min(255, red * 1.5 + 30), green * 0.95 + 15, Math.min(255, blue * 1.5 + 38)]
        : [red, green, blue];
      if (fill && glyph === ' ') glyph = '+';
      if (fill && glyph === '.') glyph = '*';
      cells.push([glyph, x, y - 1, color]);
      fill = undefined;
    },
  };
  const renderer = new AsciiRenderer({ getContext: () => context }, tuning);
  renderer.setTheme('dark');
  renderer.setAnimal(animal, tuning);
  renderer.resize(width, height, 1);

  return Array.from({ length: frames + extraFrames }, () => {
    cells = [];
    flock.step(timestep);
    renderer.render(flock, timestep);
    return cells;
  });
}

async function sampleKoi() {
  const { koi } = await import(pathToFileURL(resolve(pondSource, 'src/koi.js')));
  const swims = [
    { from: [488, 166], to: [-192, 86], offset: 0.02, length: 174, variety: 'kohaku' },
    { from: [390, 314], to: [-166, 184], offset: 0.34, length: 150, variety: 'sanke' },
    { from: [492, 258], to: [-174, 138], offset: 0.67, length: 157, variety: 'tancho' },
  ];
  const species = koi({ count: swims.length, young: 0 });
  const pond = { width, height, creatures: [], nextId: 1 };
  species.seed(pond);

  const cellW = 8;
  const cellH = 10;
  const cols = Math.ceil(width / cellW);
  const rows = Math.ceil(height / cellH);
  const grid = {
    shadow: new Uint8Array(cols * rows),
    tile: new Uint32Array(cols * rows),
    tileAlpha: new Float32Array(cols * rows),
    glyph: new Uint16Array(cols * rows),
    color: new Uint32Array(cols * rows),
    alpha: new Float32Array(cols * rows),
  };
  const palette = {
    ...species.colors.dark,
    bg: [20, 25, 36], white: [255, 255, 255], fin: [220, 229, 252],
    hi: [[126, 9, 32], [189, 18, 30], [234, 32, 24], [255, 61, 19], [255, 101, 25], [255, 154, 35]],
    tile: [0.87, 1], alpha: 1, depthFloor: 0.92, ink: 1,
  };
  const renderer = { cellW, cellH, cols, rows, grid, palette };

  return Array.from({ length: frames }, (_, frame) => {
    for (const values of Object.values(grid)) values.fill(0);
    for (const [index, fish] of pond.creatures.entries()) {
      const { from, to, offset, length, variety } = swims[index];
      const progress = ((frame / frames + 1 - offset) % 1) / 0.92;
      if (progress >= 1) continue;
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const distance = Math.hypot(dx, dy);
      const phase = 2 * Math.PI * (progress * 7 + offset);
      fish.length = length;
      fish.variety = variety;
      fish.depth = 1;
      fish.heading = Math.atan2(dy, dx);
      fish.phase = phase;
      fish.finPhase = phase / 2;
      fish.beat = 0.5 + 0.25 * Math.cos(phase / 2);
      const nodeCount = fish.nodes.length / 2;
      for (let n = 0; n < nodeCount; n++) {
        const p = progress - length * n / ((nodeCount - 1) * distance);
        fish.nodes[n * 2] = from[0] + dx * p;
        fish.nodes[n * 2 + 1] = from[1] + dy * p + 16 * Math.sin(p * 2 * Math.PI + offset * 4);
      }
      species.draw(renderer, fish, frame * timestep);
    }

    const cells = [];
    for (let i = 0; i < grid.glyph.length; i++) {
      if (!grid.glyph[i]) continue;
      let glyph = String.fromCharCode(grid.glyph[i]);
      const tile = grid.tileAlpha[i];
      if (glyph === ' ') {
        if (tile < 0.22) continue;
        glyph = ':';
      }
      const ink = tile > 0 ? grid.tile[i] : grid.color[i];
      const rgb = [ink >>> 16, (ink >>> 8) & 255, ink & 255];
      const x = (i % cols + 0.5) * cellW;
      const y = (Math.floor(i / cols) + 0.5) * cellH;
      cells.push([glyph, x, y, rgb]);
    }
    return cells;
  });
}

process.stdout.write(JSON.stringify({ koi: await sampleKoi(), jellyfish: await sampleJellyfish() }));
