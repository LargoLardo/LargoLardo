// Export glyphs from the upstream renderer instead of copying each animal's geometry.
import { registerHooks } from 'node:module';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [upstream, width, height, frames] = process.argv.slice(2);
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

const settings = {
  koi: { direction: 152, size: 1.65, speed: 1.9 },
  jellyfish: { direction: 125, size: 1.55, speed: 1.65 },
  cranes: { direction: 150, size: 1.65, speed: 1.2 },
  crabs: { direction: 169, size: 1.45, speed: 1.5, rest: 0.25 },
};
const starts = [[350, 181], [242, 248], [412, 122], [464, 269]];
const samples = {};

for (const [name, motion] of Object.entries(settings)) {
  const animal = (await load(`animals/${name}.ts`))[name];
  const tuning = { ...animal.defaults, ...motion, farthest: 0.65, fog: 0, grid: 0, trail: 0, detail: 0.5 };
  const flock = new Flock(animal, tuning, starts.length);
  flock.resize(Number(width), Number(height));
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
      const color = (fill ?? this.fillStyle).match(/\d+/g).map(Number);
      cells.push([glyph, x, y - 1, color]);
      fill = undefined;
    },
  };
  const renderer = new AsciiRenderer({ getContext: () => context }, tuning);
  renderer.setTheme('dark');
  renderer.setAnimal(animal, tuning);
  renderer.resize(Number(width), Number(height), 1);

  samples[name] = Array.from({ length: Number(frames) }, () => {
    cells = [];
    flock.step(0.05);
    renderer.render(flock, 0.05);
    return cells;
  });
}

process.stdout.write(JSON.stringify(samples));
