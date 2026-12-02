# film/kit - motion and composition kit

Ready-made building blocks for premium, layered scenes. Use them instead of writing the same animation code in every page.
Everything draws from `t` only (OpenFilm's rule). A page in `film/` loads them like this:

```html
<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="kit/kit.css"><link rel="stylesheet" href="style.css">
</head><body>
<div class="k-stage">
  <div class="k-card" id="bg" style="left:90px;top:330px;width:900px;height:600px"><img src="assets/stock/s03/img1.jpg"></div>
  <div class="k-layer" id="objs">
    <img class="k-cutout" src="assets/stock/s03/img2.png" data-x="300" data-y="900" data-r="-8" data-s="0.9" data-depth="0.8" style="width:520px">
    <img class="k-cutout" src="assets/stock/s03/img4.png" data-x="780" data-y="760" data-r="6" data-depth="0.5" style="width:420px">
  </div>
  <div class="k-headline" id="h" style="left:80px;top:220px;font-size:120px">Bees <span class="k-accent">see</span> UV</div>
  <div class="k-vignette"></div><div class="k-grain"></div>
</div>
<script type="module">
import * as K from "./kit/kit.js";
const D = 3.2;                                   // this page's length (= its clip length in film.html)
K.page(D, (t) => {
  K.kenBurns(document.getElementById("bg"), t, D, { to: 1.1, x: -30 });
  K.collage(document.querySelectorAll("#objs .k-cutout"), t, 0.15);
  K.reveal(document.getElementById("h"), t, 0.0, { from: "up", dur: 0.45 });
});
</script></body></html>
```

## kit.js

| function | what it does |
|---|---|
| `page(duration, draw)` | declares `window.film` (waits for images) |
| `prog(t, at, dur, ease)` / `ease.*` / `lerp` / `clamp` / `rng(seed)` | timing helpers; `rng` is deterministic (never use Math.random) |
| `kenBurns(el, t, total, {from,to,x,y})` | slow push/pan on a photo or layer |
| `cameraPush(el, t, total, {to, fx, fy})` | push towards a focus point (hero scenes) |
| `parallax(els, t, total, {dx,dy,zoom})` | 2.5D depth: elements with `data-depth` 0 (far) .. 1 (near) move at different speeds |
| `reveal(el, t, at, {from, dur, dist})` | entrance: up / down / left / right / scale / fade / blur |
| `stagger(els, t, at, gap, opts)` | the same entrance for a list, one after another |
| `collage(els, t, at, {gap, spread, seed})` | cut-outs fly in from scattered positions (`data-x`, `data-y`, `data-r`, `data-s`, `data-depth`), then float |
| `float(el, t, {amp, period})` | gentle continuous bob so a held frame stays alive |
| `typeOn(el, text, t, at, cps)` | typewriter with caret (notes app, search bar, chat) |
| `countUp(el, t, at, dur, to, {suffix})` | numbers counting up |
| `drawPath(path, t, at, dur)` | draws an SVG arrow/outline/leader line |
| `wall = wordWallBuild(el, phrase, rows, {hot})` + `wordWall(wall, t)` | the repeated-phrase kinetic wall, painted on a canvas (rows may run off the frame on purpose); style it with `.k-wall` + `font-size` |
| `whipOut(el, t, total)` | fast blur/slide out in the last 0.25 s: an edited cut instead of a fade |

## 3D: real objects that turn (`kit/model3d.js`, three.js bundled in `kit/three/`)

Scene candidates of type **model** (`M1`, `M2` on the contact sheet) are real 3D models (`.glb` or `.gltf` with its files in the
same folder). Show them big and alive - a turning hero object, or one 3D object in the middle of a collage:

```html
<script type="importmap">{"imports":{"three":"./kit/three/three.module.min.js","three/addons/":"./kit/three/addons/"}}</script>
...
<div id="m" style="position:absolute;left:40px;top:420px;width:1000px;height:1000px"></div>
<script type="module">
import * as K from "./kit/kit.js"; import { model3d } from "./kit/model3d.js";
const D = 3.5;
const obj = model3d(document.getElementById("m"), "assets/stock/s02/model1/model.glb", { spin: 45, tilt: 15, push: .12, duration: D, float: 1 });
K.page(D, (t) => { obj.draw(t); /* ...other layers... */ }, { ready: () => obj.load() });
</script>
```

Options: `spin` (deg/s), `tilt` (camera height, deg), `start` (deg), `zoom`, `push` (camera push over the clip), `float`, `exposure`.
The import map must come before the module script. Pass `ready: () => obj.load()` (a function), never load the model yourself.
At most 2 models in one page (each is a WebGL canvas). The background stays transparent: put the page's own background behind it.

**3D icons** (`icon3d`: 3dicons, Icons8 3D Fluency) are transparent PNG/WebP renders of objects - use them like cut-outs
(`.k-cutout`, `collage`, `float`), several at once, in different sizes; never inside a white box.

## kit.css

`.k-stage` `.k-layer` `.k-photo` `.k-photo-bg` (blurred fill behind a photo of another shape) `.k-scrim` (top/bottom darkening for text)
`.k-cutout` (contact shadow for PNG objects) `.k-glow` `.k-card` `.k-glass` `.k-polaroid` `.k-phone` + `.k-screen` (phone mockup)
`.k-headline` `.k-kicker` `.k-accent` `.k-accent2` `.k-outline` `.k-label` (pill label) `.k-number` `.k-wall` `.k-vignette` `.k-grain` `.k-lightleak`.

**White page (channel rule):** every scene sits on a white page (`--k-bg: #ffffff`): dark ink text, photos inside `.k-card` /
`.k-polaroid` frames or as torn-paper / sticker cut-outs, objects with soft contact shadows. Keep `--k-bg` white even when the template is
dark - take only its fonts, accent colours and layout. Text placed over a photo gets `.k-onphoto` (white with a shadow).

Colours and fonts are CSS variables (`--k-bg`, `--k-accent`, `--k-font`, ...): set the accents and fonts in `film/style.css` from the
template so the kit follows the channel style. Do not edit files in `kit/`; copy a function into a page only if you need to change it.
