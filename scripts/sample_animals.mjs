// Export glyphs from the upstream renderer instead of copying each animal's geometry.
import { registerHooks } from 'node:module';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [upstream, ...dimensions] = process.argv.slice(2);
const [width, height, frames, timestep] = dimensions.map(Number);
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
const { smoothstep, TAU } = await load('math.ts');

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
    ...animal.defaults, fog: 0, grid: 0, trail: 0, detail: 0.5,
  };
  // The bell enters and every tentacle exits offscreen before a path wraps.
  const paths = [
    { from: [534, 278], to: [-260, -65], offset: 0.00, span: 132 },
    { from: [410, 374], to: [-250, 25], offset: 0.78, span: 115 },
    { from: [548, 316], to: [-295, -60], offset: 0.50, span: 148 },
    { from: [526, 207], to: [-240, -120], offset: 0.25, span: 108 },
  ];
  const flock = new Flock(animal, tuning, paths.length);
  flock.resize(width, height);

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

  // The upstream bell uses shape(), while the arms and tentacles use toWorld().
  const pen = renderer.pen;
  const jellies = new Map(flock.creatures.map(jelly => [jelly.id, jelly]));
  const toWorld = pen.toWorld.bind(pen);
  pen.toWorld = (pose, u, v, out) => {
    const trailing = Math.max(0, -u - 0.04);
    const { phase } = jellies.get(pose.id);
    const flare = 1.05 + 0.65 * Math.cos(phase - trailing * 2.8);
    const curl = 0.07 * trailing ** 2 * Math.sin(phase - trailing * 4);
    return toWorld(pose, u, v * (1 + trailing * flare) + curl, out);
  };
  const line = pen.line.bind(pen);
  pen.line = (x0, y0, x1, y1, color, depth, tip, fog = pen.fogFor(depth)) => {
    line(x0, y0, x1, y1, color, depth, tip, fog * 0.74);
  };

  return Array.from({ length: frames }, (_, frame) => {
    cells = [];
    const time = frame / frames;
    // One full turn of the renderer's tentacle twist fits exactly in the clip.
    flock.time = time * TAU / 0.6;
    for (const [index, jelly] of flock.creatures.entries()) {
      const { from, to, offset, span } = paths[index];
      const progress = (time + offset) % 1;
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const sway = TAU * progress + index;
      jelly.span = span;
      jelly.phase = TAU * (progress * 5 + offset);
      jelly.heading = Math.atan2(dy, dx) + 0.11 * Math.sin(sway);
      jelly.turn = 0.16 * Math.cos(sway);
      const pulse = (jelly.phase / TAU) % 1;
      jelly.squeeze = pulse < 0.22 ? smoothstep(0, 0.22, pulse) : 1 - smoothstep(0.22, 1, pulse);
      const surge = 6 * Math.sin(jelly.phase);
      jelly.x = from[0] + dx * progress + surge * Math.cos(jelly.heading);
      jelly.y = from[1] + dy * progress + surge * Math.sin(jelly.heading) + 10 * Math.sin(sway);
    }
    renderer.render(flock, timestep);
    return cells;
  });
}

process.stdout.write(JSON.stringify(await sampleJellyfish()));
