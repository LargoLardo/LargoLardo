// Export glyphs from the upstream renderer instead of copying each animal's geometry.
import { registerHooks } from 'node:module';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [upstream, ...dimensions] = process.argv.slice(2);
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

process.stdout.write(JSON.stringify(await sampleJellyfish()));
