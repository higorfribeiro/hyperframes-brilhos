# hyperframes-brilhos

**English** · [Português](README.pt-BR.md)

A golden sparkle engine for videos made with [HyperFrames](https://hyperframes.heygen.com),
built on [three.js](https://threejs.org) and [three.quarks](https://github.com/Alchemist0823/three.quarks).
("Brilhos" is Portuguese for "sparkles".)

![Frame from the example: golden sparkle trails and sparkles falling from the letters](docs/exemplo.jpg)

It does two effects:

- **Trails:** a sparkle travels along a curved path and leaves a trail of dust, bokeh,
  little stars and haze that stays alive after it passes.
- **Showers:** delicate sparkles break off from a point (the foot of a letter, for
  example) and fall, swaying.

The key feature is **determinism**: the same instant always produces the same frame,
no matter what order frames are requested in or how many workers render at once.
That is what HyperFrames needs for a correct render (tested with 6 workers: zero pixel
difference).

## About the names

The API is written in Portuguese, so the option names are Portuguese words. The tables
below translate each one. The main ones:

| Name | Meaning |
| --- | --- |
| `HFBrilhos.criar` | create the engine |
| `emissores` | emitters (trails) |
| `chuvas` | showers (falling sparkles) |
| `caminho` | path |
| `semente` | seed |
| `largura`, `altura` | width, height |
| `desenhar(t)` | draw the frame at time `t` |

## How to use

Copy `brilhos/hf-brilhos.js` into your HyperFrames project. It is a single file with
no dependencies: three.js and three.quarks are already bundled inside.

```html
<!-- the canvas sits on top of everything in "screen" mode, so its black background disappears -->
<canvas id="brilhos" width="1920" height="1080" data-layout-ignore
        style="position:absolute; inset:0; mix-blend-mode:screen; pointer-events:none"></canvas>

<script src="brilhos/hf-brilhos.js"></script>
<script>
  // Create the engine synchronously, together with your GSAP timeline.
  HFBrilhos.criar({
    canvas: document.getElementById("brilhos"),
    largura: 1920,
    altura: 1080,
    semente: 2026,
    emissores: [
      { id: "alto",
        caminho: [[-80, 520], [520, 230], [1080, 300], [1720, 60]],
        inicio: 0.3, duracaoPercurso: 1.6, repetirACada: 2.6, fim: 7.6 }
    ],
    chuvas: [
      { id: "letra-0", x: 555, y: 600, t: 2.0, quantidade: 10 }
    ]
  });
</script>
```

The engine listens to HyperFrames' `hf-seek` event and draws each frame by itself.
To drive it manually instead, pass `ouvirSeek: false` and call `motor.desenhar(t)`.

The full example is in [`index.html`](index.html): two sparkle passes and ten letters
that release sparkles as they land. To watch it:

```bash
npx hyperframes preview
npx hyperframes render --output exemplo.mp4
```

## Options

### `HFBrilhos.criar(options)`

| Option | Default | What it does |
| --- | --- | --- |
| `canvas` | — | `<canvas>` to draw on. Black background with additive particles: use `mix-blend-mode: screen`. |
| `largura`, `altura` | 1920, 1080 | Width and height of the frame in pixels. |
| `semente` | 1 | Seed, a number or a string. Changing it changes the whole drawing. |
| `fps` | 30 | Frames per second of the render. |
| `passosPorQuadro` | 2 | Simulation steps per frame. |
| `ouvirSeek` | true | Listen to HyperFrames' `hf-seek` and draw automatically. |
| `emissores` | [] | List of trails (below). |
| `chuvas` | [] | List of showers (below). |

### `emissores` (trails)

| Field | Default | What it does |
| --- | --- | --- |
| `id` | — | Emitter name. It feeds the seed: renaming it changes the drawing. |
| `caminho` | — | Path: `[[x, y], ...]` in frame pixels, at least 2 points. Smoothed (Catmull-Rom). |
| `inicio` | 0 | Start: second when the first pass begins. |
| `duracaoPercurso` | 1.4 | Seconds the head takes to travel the path. |
| `repetirACada` | 0 | Repeat every N seconds, from the start of one pass to the next. 0 = a single pass. |
| `fim` | never | End: second by which the emitter has fully faded out. |
| `desvanecer` | 0.8 | Fade: seconds spent fading out before `fim`. |
| `intensidade` | 1 | Intensity, 0 to 1: number of particles. |
| `intensidadeRepeticao` | 0.7 | Strength of the passes after the first one. |
| `escala` | 1 | Scale: multiplies particle sizes and trail width. |
| `largura` | 42 | Half width of the trail in pixels, before scale. |
| `mistura` | 1 each | Mix: `{ poeira, bokeh, estrelas, nevoa }` (dust, bokeh, stars, haze), the dose of each particle type. |

### `chuvas` (showers)

| Field | Default | What it does |
| --- | --- | --- |
| `id` | — | Shower name. It feeds the seed: give each letter its own name. |
| `x`, `y` | — | Point the sparkles break off from, in frame pixels. |
| `t` | — | Second when particles start being born. |
| `largura` | 40 | Width: horizontal band, in pixels, where particles are born. |
| `quantidade` | 10 | Exact number of particles. |
| `vida` | 1.2 | Life: maximum duration in seconds. Each particle lives 80% to 100% of it. |
| `intensidade` | 1 | Intensity, 0 to 1: particle brightness. |
| `escala` | 1 | Scale: multiplies sizes, fall distance and sway. |
| `espalhar` | 0.15 | Spread: seconds over which the births are distributed. |
| `quedaMin`, `quedaMax` | 120, 280 | Minimum and maximum total fall, in pixels, over the particle's life. |
| `fracaoEstrelas` | 0.3 | Fraction of particles that are little stars. The rest are dust. |

### What `criar()` returns

| Function | What it does |
| --- | --- |
| `desenhar(t)` | Draws the frame at time `t` (seconds). |
| `posicaoDaCabeca(id, t)` | Position of the trail head: `{ x, y, progresso, passada }` (progress, pass number), or `null`. |
| `estatisticas()` | Statistics: particle count, simulated steps and rebuilds. |
| `assinatura()` | Signature: a hash of the state, for determinism tests. |
| `destruir()` | Destroy: releases the WebGL context and the listeners. |

## How determinism works

- The simulation advances in fixed steps (2 per frame at 30 fps = 1/60 s).
- Every random draw in three.quarks comes from a `mulberry32` generator that is
  re-seeded before each system, at every step, from the seed, the emitter, the particle
  type and the step number.
- The final bundle replaces `Math.random`, `performance.now` and `requestAnimationFrame`
  with fixed versions, and the bundler checks that no original call is left.
- Textures are computed from formulas, synchronously, without loading images.
- If the requested instant is earlier than what has already been simulated, everything
  is rebuilt and simulated from zero up to that point. A worker that starts mid-film
  does this warm-up once and then only moves forward.

## Changing the code

The commented source (in Portuguese) is in `brilhos/fonte/`. After editing, rebuild
the single file (needs Node 18+ and, the first time, internet access so `npx` can
download esbuild):

```bash
node brilhos/empacotar.mjs
```

The libraries used for bundling are in `vendor/`: three 0.187.0, three.quarks 0.18.0
and quarks.core 0.18.0.

## Tests

The tests in `testes/` use the same configuration as the example:

```bash
node testes/estado.cjs                                     # state determinism, cost and particle count
python testes/fluidez.py <frames-folder>                   # motion smoothness
python testes/comparar.py <folder-a> <folder-b>            # pixel difference between two renders
python testes/folhas.py <frames-folder>                    # contact sheets for a visual check
```

The Python tests need `numpy` and `Pillow`.

## License

MIT, see [LICENSE](LICENSE). The bundled three.js and three.quarks are MIT as well;
their notices are in [`vendor/`](vendor) and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by Bluedog Media.
