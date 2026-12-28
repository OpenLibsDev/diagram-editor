# Diagram editor

[![npm](https://img.shields.io/npm/v/@openlibsdev/diagram-editor?label=npm&color=0d6efd)](https://www.npmjs.com/package/@openlibsdev/diagram-editor) [![CI](https://github.com/OpenLibsDev/diagram-editor/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenLibsDev/diagram-editor/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-198754)](https://github.com/OpenLibsDev/diagram-editor/blob/main/LICENSE) [![Texts in 29 languages](https://img.shields.io/badge/texts-29_languages-6f42c1)](https://openlibs.dev/en/lib/diagram-editor/)

**Diagram model and drawing: flowcharts, org charts, network and electrical diagrams. Shapes, connectors with automatic routing, groups, pages, templates, export to SVG, PNG and PDF. No DOM needed for the model.**

[Live app](https://openlibs.dev/en/app/diagram-editor/) · [Documentation](https://openlibs.dev/en/lib/diagram-editor/) · [Demo page](demo/index.html) · [npm](https://www.npmjs.com/package/@openlibsdev/diagram-editor) · [All OpenLibs libraries](https://openlibs.dev/en/lib/)

<a href="https://openlibs.dev/en/app/diagram-editor/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/OpenLibsDev/diagram-editor/main/.github/screenshots/dark.png">
    <img src="https://raw.githubusercontent.com/OpenLibsDev/diagram-editor/main/.github/screenshots/light.png" alt="Diagram editor: the app" width="880">
  </picture>
</a>

`@openlibsdev/diagram-editor` is the code of the free [Diagram editor](https://openlibs.dev/en/app/diagram-editor/) app on OpenLibs, in two parts:

- **the library** — `import DiagramEditor from "@openlibsdev/diagram-editor"`: an ES module with no interface and no texts, for your own UI;
- **the app** — `import { init } from "@openlibsdev/diagram-editor/ui"`: the same app as on openlibs.dev, with its HTML template, styles, texts in 29 languages and a light and a dark theme, built on [App-Kit](https://github.com/OpenLibsDev/app-kit).

It runs in the browser: files are processed on the device and are not uploaded anywhere. Free, no sign-up.

**Documentation in 29 languages:** [العربية](https://openlibs.dev/ar/lib/diagram-editor/) · [བོད་ཡིག](https://openlibs.dev/bo/lib/diagram-editor/) · [Català](https://openlibs.dev/ca/lib/diagram-editor/) · [Čeština](https://openlibs.dev/cs/lib/diagram-editor/) · [Deutsch](https://openlibs.dev/de/lib/diagram-editor/) · [English](https://openlibs.dev/en/lib/diagram-editor/) · [Español](https://openlibs.dev/es/lib/diagram-editor/) · [Euskara](https://openlibs.dev/eu/lib/diagram-editor/) · [فارسی](https://openlibs.dev/fa/lib/diagram-editor/) · [Français](https://openlibs.dev/fr/lib/diagram-editor/) · [עברית](https://openlibs.dev/he/lib/diagram-editor/) · [हिन्दी](https://openlibs.dev/hi/lib/diagram-editor/) · [Hrvatski](https://openlibs.dev/hr/lib/diagram-editor/) · [Magyar](https://openlibs.dev/hu/lib/diagram-editor/) · [Bahasa Indonesia](https://openlibs.dev/id/lib/diagram-editor/) · [Íslenska](https://openlibs.dev/is/lib/diagram-editor/) · [Italiano](https://openlibs.dev/it/lib/diagram-editor/) · [日本語](https://openlibs.dev/ja/lib/diagram-editor/) · [한국어](https://openlibs.dev/ko/lib/diagram-editor/) · [Polski](https://openlibs.dev/pl/lib/diagram-editor/) · [Português](https://openlibs.dev/pt/lib/diagram-editor/) · [Português (Brasil)](https://openlibs.dev/pt-BR/lib/diagram-editor/) · [Română](https://openlibs.dev/ro/lib/diagram-editor/) · [Русский](https://openlibs.dev/ru/lib/diagram-editor/) · [Shqip](https://openlibs.dev/sq/lib/diagram-editor/) · [Türkçe](https://openlibs.dev/tr/lib/diagram-editor/) · [Українська](https://openlibs.dev/uk/lib/diagram-editor/) · [简体中文](https://openlibs.dev/zh-Hans/lib/diagram-editor/) · [繁體中文](https://openlibs.dev/zh-Hant/lib/diagram-editor/)

## Install

```sh
npm install @openlibsdev/diagram-editor
```

The app also needs `@openlibsdev/app-kit`, `bootstrap` and `jszip`:

```sh
npm install @openlibsdev/app-kit bootstrap jszip
```

Or install nothing: the import maps below load everything from jsDelivr.

## The library

```js
import DiagramEditor from "@openlibsdev/diagram-editor";

const d = DiagramEditor.createDiagram();
const a = DiagramEditor.addNode(d, "terminator", 40, 40, { text: "Start" });
const b = DiagramEditor.addNode(d, "rect", 40, 160, { text: "Step" });
DiagramEditor.addEdge(d, a.id, b.id);
const svg = DiagramEditor.toSVG(d);               // a string
const json = DiagramEditor.serialize(d);
```

Without a build step:

```html
<script type="module">
  import DiagramEditor from "https://cdn.jsdelivr.net/npm/@openlibsdev/diagram-editor@1.1.0/+esm";
</script>
```

### Files loaded at run time

Some files are loaded only when they are needed (`@imagemagick/magick-wasm`, `@imagemagick/magick-wasm/magick.wasm`, `dejavu-fonts/`, `google-fonts/`, `imagetracerjs`, `jspdf`). The library finds them through the page's import map, so add these entries (or point them at your own copies):

```html
<script type="importmap">
{
  "imports": {
    "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
    "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
    "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
    "google-fonts/": "https://fonts.googleapis.com/",
    "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
    "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm"
  }
}
</script>
```

### API

- `DiagramEditor.ALIGNS` — Text alignments: left, center, right.
- `DiagramEditor.APP` — Name, version and release date of the library: {name, version, created}.
- `DiagramEditor.ARROWS` — Line end markers: arrows, triangles, diamonds, circle and the ER crow's-foot ends.
- `DiagramEditor.BAND` — Height of a container's title band, in pixels.
- `DiagramEditor.DASHES` — Line styles: solid, dashed, dotted (as dash patterns).
- `DiagramEditor.DOTS` — Junction dot modes of a line: auto, on, off.
- `DiagramEditor.EDGE_DEFAULTS` — Default properties of a new line: ends, kind, arrows, color, width, style, text.
- `DiagramEditor.FORMATS` — Export formats and their MIME types.
- `DiagramEditor.IMAGE_LIMIT` — Largest picture kept in a diagram, in bytes of its data URL (3 MB).
- `DiagramEditor.LINE_KINDS` — Line kinds: straight, elbow (right angles), curved.
- `DiagramEditor.MIN_SIZE` — Smallest width and height of a shape, in pixels.
- `DiagramEditor.NODE_DEFAULTS` — Default properties of a new shape: text, fill, opacity, border, font, alignment.
- `DiagramEditor.PAGE_DEFAULTS` — Default page settings: background, transparency, grid, snapping, grid size, margin, junction dots.
- `DiagramEditor.SHAPES` — Shape types.
- `DiagramEditor.SHAPE_SETS` — Shapes by set as the editor offers them: basic, flowchart, UML, ER, BPMN, network, electrical, logic.
- `DiagramEditor.SIDES` — Sides a line can attach to: auto, top, right, bottom, left.
- `DiagramEditor.TEMPLATES` — Ready diagrams.
- `DiagramEditor.addBend(d, e, x, y)` — Adds a bend where the line passes near a point; returns its index, or -1.
- `DiagramEditor.addEdge(d, from, to, props)` — Connects two shapes.
- `DiagramEditor.addNode(d, type, x, y, props)` — Adds a shape at a point.
- `DiagramEditor.align(d, ids, how)` — Aligns items.
- `DiagramEditor.anchor(n, side)` — Point in the middle of a side of a shape's outline (taking rotation into account).
- `DiagramEditor.bounds(d, ids)` — Box around the given items (or all of them); null for an empty diagram.
- `DiagramEditor.clone(d)` — Deep copy of a diagram.
- `DiagramEditor.colorsOf(d, it, opts)` — The colors a shape or line is really drawn with: the "auto" ones worked out for its page — fill, stroke, text color and the color under its text.
- `DiagramEditor.contents(d, c)` — Shapes lying inside a container.
- `DiagramEditor.createDiagram()` — Creates an empty diagram.
- `DiagramEditor.createProject()` — Creates a project with pages.
- `DiagramEditor.cssFont(it)` — CSS font string of an item (style, weight, size, family).
- `DiagramEditor.decorationBox(d)` — Box of the page decoration (for example a drawing frame) set with setDecorations, or null.
- `DiagramEditor.distToSegment(p, a, b)` — Distance from a point to a line segment.
- `DiagramEditor.distribute(d, ids, axis)` — Spaces items evenly.
- `DiagramEditor.drawPrimitives(ctx, prims)` — Draws primitives (from primitives()) on a canvas 2D context.
- `DiagramEditor.duplicate(d, ids, dx, dy)` — Copies items and pastes them shifted by (dx, dy); returns the new ids.
- `DiagramEditor.edgeAt(d, x, y, tol)` — The topmost line passing near a point, or null.
- `DiagramEditor.edgeEnds(d, e)` — Where a line really ends: [start, end], each with point, side, pin and whether it is free.
- `DiagramEditor.electricShape(W, H, o)` — Makes an electrical symbol shape from its size and drawing (lines, pins, label place), for registerShape.
- `DiagramEditor.exportBox(d, ids)` — Area to export: the given items with their outside labels, or the whole diagram with its decoration.
- `DiagramEditor.extract(d, ids)` — Copies a part of a diagram (shapes and the lines between them) as a piece to insert elsewhere.
- `DiagramEditor.find(d, id)` — A shape or a line by its id.
- `DiagramEditor.findEdge(d, id)` — A line by its id, or null.
- `DiagramEditor.findNamedColor(text, lang)` — Finds a named color by its name in the given language ("dark blue" → #00008b).
- `DiagramEditor.findNode(d, id)` — A shape by its id, or null.
- `DiagramEditor.group(d, ids)` — Groups items.
- `DiagramEditor.insert(d, part, dx, dy)` — Inserts a piece made by extract, shifted by (dx, dy); groups get new names. Returns the new ids.
- `DiagramEditor.itemsInRect(d, box)` — Ids of the shapes and lines entirely inside a rectangle.
- `DiagramEditor.junctions(d)` — Points where junction dots are drawn (T joints and crossings of three or more wires).
- `DiagramEditor.labelPlace(n)` — Where the outside label of a symbol goes: below, above or to the right.
- `DiagramEditor.labelText(n)` — Text of a symbol's label: designator, value and text, one per line.
- `DiagramEditor.layoutTree(d, opts)` — Arranges shapes as a tree.
- `DiagramEditor.listNamedColors(lang)` — Lists the named colors with their names in the given language.
- `DiagramEditor.loadFonts(d)` — Loads the font files of every family the diagram uses, so drawing and measuring use the real fonts.
- `DiagramEditor.loadImages(d)` — Loads every picture of the diagram before drawing.
- `DiagramEditor.markup(d, opts)` — The diagram as SVG elements without the <svg> around them (to put into your own SVG).
- `DiagramEditor.move(d, ids, dx, dy)` — Moves items.
- `DiagramEditor.moveSegment(d, e, k, dx, dy)` — Moves one segment of a line as it is drawn by (dx, dy).
- `DiagramEditor.namedColorTexts(lang)` — Labels of the color field in the given language (the texts of the color picker), English for a missing language.
- `DiagramEditor.nearestPin(n, x, y, toward)` — Index of the pin of a shape nearest to a point, or -1.
- `DiagramEditor.nodeAt(d, x, y, pad)` — The topmost shape under a point (a container only on its title band and border).
- `DiagramEditor.normalize(d)` — Any object → a valid diagram: unknown values replaced by defaults, ids made unique, broken lines removed.
- `DiagramEditor.normalizeProject(p)` — Any object → a valid project with pages.
- `DiagramEditor.order(d, ids, how)` — Changes the drawing order of shapes: front, back, forward, backward.
- `DiagramEditor.orthoThrough(a, sa, vias, b, sb)` — Right-angle polyline from one point through via points to another, leaving and entering along the given sides.
- `DiagramEditor.pageImageMarkup(d, box, id)` — The page’s picture (page.image: {src, fit: cover|contain|stretch|tile, opacity}) as SVG elements filling the given area, to put under the drawing in your own SVG; "" when there is none. toSVG, toCanvas and toBlob draw it themselves.
- `DiagramEditor.parse(data)` — JSON → diagram or project.
- `DiagramEditor.pins(n)` — Pins of a shape as seen (electrical and logic symbols): [{x, y, side}].
- `DiagramEditor.primitives(d, opts)` — The diagram as a list of drawing primitives (paths, texts, pictures), ready for canvas or SVG.
- `DiagramEditor.registerShape(type, shape)` — Adds a shape type.
- `DiagramEditor.remove(d, ids)` — Removes items.
- `DiagramEditor.removeBend(e, i)` — Removes a bend of a line by its index.
- `DiagramEditor.resetBends(e)` — Removes all manual bends of a line (back to automatic routing).
- `DiagramEditor.rotate(d, ids, dir)` — Turns shapes by a quarter turn (1: clockwise, -1: counter-clockwise) around their centres.
- `DiagramEditor.route(d, e)` — Recomputes the path of a connector.
- `DiagramEditor.scalePath(d, sx, sy)` — Scales SVG path data (M L H V Q C A Z) by sx and sy.
- `DiagramEditor.serialize(x)` — Diagram or project → JSON.
- `DiagramEditor.setCornerJoins(on)` — Turns junction dots at wire corners on or off.
- `DiagramEditor.setDecorations(fn)` — Sets a function that draws a page decoration (for example a drawing frame and title block).
- `DiagramEditor.setProjectHook(fn)` — Sets a function called on every project being opened (to migrate or complete its data).
- `DiagramEditor.setRefText(fn)` — Sets a function that formats designators in labels.
- `DiagramEditor.setTheme(o)` — Sets the color a transparent page is seen on — the light or dark background of your page: setTheme({ surface: "#212529" }). The "auto" colors follow it.
- `DiagramEditor.sheetPlan(box)` — How a diagram is cut into A4 sheets at real size: orientation, columns, rows, tile size.
- `DiagramEditor.snap(d, v)` — Rounds a coordinate to the grid when snapping is on.
- `DiagramEditor.splitWire(d, edgeId, x, y)` — Splits a wire at a point with a junction; returns the junction shape, or null.
- `DiagramEditor.template(name, texts)` — A ready diagram by template name, with your own texts.
- `DiagramEditor.textBox(n)` — Box where a shape's text is placed, with its lines and alignment.
- `DiagramEditor.textFontData` — Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values.
- `DiagramEditor.toBlob(d, format, opts)` — Diagram as a file: svg, png, jpeg, webp, pdf.
- `DiagramEditor.toCanvas(d, opts)` — Diagram as a <canvas>.
- `DiagramEditor.toSVG(d, opts)` — Diagram as SVG.
- `DiagramEditor.ungroup(d, ids)` — Ungroups the groups of the given items; returns how many shapes left a group.
- `DiagramEditor.visualBox(n)` — Everything a shape takes in the picture: its box and an outside label.
- `DiagramEditor.wirePoint(d, x, y, tol, except)` — Point on the nearest wire within a distance, or null (a dropped wire end lands there).
- `DiagramEditor.withContents(d, ids)` — The ids plus the contents of every container among them.
- `DiagramEditor.withGroups(d, ids)` — The ids plus the other members of their groups.
- `DiagramEditor.wrapText(text, it, maxWidth)` — Splits text into lines no wider than a width (words kept whole).

The full reference, in 29 languages: https://openlibs.dev/en/lib/diagram-editor/ · TypeScript types: `index.d.ts`.

## React, Vue and Svelte

Ready components, one file each: they draw when they mount, follow new props and clean up when they unmount.

- React 18 and 19: [`examples/react/Flowchart.jsx`](https://github.com/OpenLibsDev/diagram-editor/blob/main/examples/react/Flowchart.jsx)
- Vue 3 (`<script setup>`): [`examples/vue/Flowchart.vue`](https://github.com/OpenLibsDev/diagram-editor/blob/main/examples/vue/Flowchart.vue)
- Svelte 5 (runes): [`examples/svelte/Flowchart.svelte`](https://github.com/OpenLibsDev/diagram-editor/blob/main/examples/svelte/Flowchart.svelte)

Install the library with npm, and give the page the import map of the files it loads at run time (above). With server rendering (Next.js, Nuxt, SvelteKit), show the component only in the browser. On the [documentation page](https://openlibs.dev/en/lib/diagram-editor/#usage) each one opens as a ready Vite project on StackBlitz.

## The app

The whole app in a page of yours: Bootstrap 5.3 for the look, an import map for the modules, an element where the app goes.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Diagram editor</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
  <script type="importmap">
  {
    "imports": {
      "@openlibsdev/diagram-editor": "https://cdn.jsdelivr.net/npm/@openlibsdev/diagram-editor@1.1.0/src/diagram-editor.js",
      "@openlibsdev/diagram-editor/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/diagram-editor@1.1.0/src/diagram-editor_ui.js",
      "@openlibsdev/diagram-editor/": "https://cdn.jsdelivr.net/npm/@openlibsdev/diagram-editor@1.1.0/",
      "@openlibsdev/font-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge.js",
      "@openlibsdev/font-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge_ui.js",
      "@openlibsdev/font-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/",
      "@openlibsdev/image-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge.js",
      "@openlibsdev/image-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge_ui.js",
      "@openlibsdev/image-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/",
      "@openlibsdev/app-kit": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/app-kit/app-kit.js",
      "@openlibsdev/app-kit/shared/": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/shared/",
      "@openlibsdev/text-to-speech": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech.js",
      "@openlibsdev/text-to-speech/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech_ui.js",
      "@openlibsdev/text-to-speech/": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/",
      "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
      "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
      "@popperjs/core": "https://cdn.jsdelivr.net/npm/@popperjs/core@2.11.8/+esm",
      "@simonwep/pickr": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/pickr.min.mjs",
      "@simonwep/pickr/dist/themes/classic.min.css": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/themes/classic.min.css",
      "bootstrap": "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.esm.min.js",
      "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
      "google-fonts/": "https://fonts.googleapis.com/",
      "harfbuzzjs": "https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/index.mjs",
      "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
      "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm",
      "jszip": "https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm"
    }
  }
  </script>
</head>
<body>
  <main class="container py-3">
    <div data-ol-mount></div>
  </main>
  <script type="module">
    import { init } from "@openlibsdev/diagram-editor/ui";
    const app = await init({ lang: "en" });
  </script>
</body>
</html>
```

`init(options)` builds the app and resolves with it (`App` in `ui.d.ts`):

- `lang` — the language of its texts, one of the 29 below; `"en"` by default;
- `mount` — where it goes: an element or a CSS selector; by default the element with `data-ol-mount`, else the end of `<body>`;
- `template` — the address of your own template (see below).

The running app: `app.setLang("de")`, `app.log("ok", "Done")`, `app.project()` (the project as an object), `app.exportProject()`, `app.openProject(data)`, `app.t(key)` …

### Language and theme

The texts come in 29 languages: `ar`, `bo`, `ca`, `cs`, `de`, `en`, `es`, `eu`, `fa`, `fr`, `he`, `hi`, `hr`, `hu`, `id`, `is`, `it`, `ja`, `ko`, `pl`, `pt`, `pt-BR`, `ro`, `ru`, `sq`, `tr`, `uk`, `zh-Hans`, `zh-Hant`. Switch without a reload with `app.setLang(code)` or with the event the OpenLibs apps listen to:

```js
document.dispatchEvent(new CustomEvent("app:lang", { detail: { code: "de" } }));
```

The app sets `<html lang dir>`: Arabic, Hebrew and Persian go right to left.

The light or dark look is Bootstrap's `data-bs-theme` on `<html>`. After you switch it, tell the app, so that what it draws itself (canvases, previews) follows:

```js
document.documentElement.setAttribute("data-bs-theme", "dark");
document.dispatchEvent(new CustomEvent("app:theme", { detail: { mode: "dark", dark: true } }));
```

### The template

The app's markup is `src/diagram-editor_tpl.html`: blocks (`<template data-block="name">`) that go into App-Kit's frame — the title bar, the toolbar, the "Settings" and "Result" cards, the windows. Its texts are keys (`data-i18n="key"`), filled from `src/locales/<lang>.json`.

- **One block of your own**: put `<template data-block="name">…</template>` into your page; the app takes it instead of its own.
- **A template of your own**: copy `src/diagram-editor_tpl.html`, change it, and pass its address: `init({ template: "/my/diagram-editor_tpl.html" })`.
- **Only some blocks**: a template that builds on this one gives only the blocks it changes: `<template data-extends="@openlibsdev/diagram-editor/src/diagram-editor_tpl.html"></template>` and then its blocks (the address is found through the import map).

Keep the `id` and `data-*` attributes the code uses; the classes and the layout are yours. The common styles are `src/shared/layout.css` of App-Kit (linked by the app when the page does not), its own are in `src/diagram-editor.css`.

### Working offline

The toolbar gets an **Offline** button: it keeps the app and everything it needs on the device, so the app opens and works without the network. It needs one file on your site, App-Kit's service worker: copy `src/app-kit/offline-worker.js` of `@openlibsdev/app-kit` next to your page as `sw.js` and register it there:

```html
<script>
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
</script>
```

Without it there is no button, so a page never shows one that cannot work. The worker serves only the files the button kept (your site's files from the network first, so an update is never mixed with old code; the kept copy only without the network); every other request of your site goes to the network as before. The button's texts come in the 29 languages.

### Demo

`demo/index.html` is a page with the app, a light / dark switch and a language menu. Serve the package folder and open it:

```sh
npx serve .
# then http://localhost:3000/demo/
```

It loads the package's own files from `../src/` and the rest from jsDelivr. Its `sw.js` is App-Kit's worker: the Offline button works there too.

## Dependencies

| Package | Version | License |
|---|---|---|
| [@imagemagick/magick-wasm](https://github.com/dlemstra/magick-wasm) | 0.0.35 | Apache-2.0 |
| [@popperjs/core](https://github.com/floating-ui/floating-ui) | 2.11.8 | MIT |
| [@simonwep/pickr](https://github.com/simonwep/pickr#readme) | 1.10.2 | MIT |
| [bootstrap](https://getbootstrap.com/) | 5.3.9 | MIT |
| [bootstrap-icons](https://icons.getbootstrap.com/) | 1.11.3 | MIT |
| [dejavu-fonts-ttf](https://dejavu-fonts.github.io/) | 2.37.3 | Bitstream-Vera |
| [Google Fonts](https://fonts.google.com/) |  | OFL-1.1 (each font its own) |
| [harfbuzzjs](https://harfbuzz.github.io/harfbuzzjs) | 1.6.4 | MIT |
| [imagetracerjs](https://github.com/jankovicsandras/imagetracerjs#readme) | 1.2.6 | Unlicense |
| [jspdf](https://github.com/parallax/jsPDF) | 4.2.1 | MIT |
| [jszip](https://github.com/Stuk/jszip) | 3.10.1 | (MIT OR GPL-3.0-or-later) |

Each is loaded from its own address (jsDelivr, esm.sh, unpkg or the import map you give); this package holds none of their files.

## Contributing

Bug reports, ideas and better translations are welcome: see [CONTRIBUTING.md](https://github.com/OpenLibsDev/diagram-editor/blob/main/CONTRIBUTING.md). A security problem: please report it privately, as [SECURITY.md](https://github.com/OpenLibsDev/diagram-editor/blob/main/SECURITY.md) says.

## License

MIT © 2026 OpenLibs team · [openlibs.dev](https://openlibs.dev)
