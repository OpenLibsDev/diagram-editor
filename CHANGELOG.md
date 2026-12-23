# Changelog

## 1.1.0

- page.image = { src, fit, opacity } puts a picture under the drawing, over the page color; fit is cover, contain, stretch or tile.
- The app in the package: its interface (`src/diagram-editor_ui.js`, `import { init } from "@openlibsdev/diagram-editor/ui"`), its HTML template (`src/diagram-editor_tpl.html`), styles and texts in 29 languages, a demo page (`demo/index.html`) and types (`ui.d.ts`). `init({ template })` takes a template of your own. The app is built on [`@openlibsdev/app-kit`](https://github.com/OpenLibsDev/app-kit).
- Release notes: https://openlibs.dev/en/blog/diagram-editor-library-1-1-0/

## 1.0.1

- Text of new shapes and connectors now uses font-forge's default family for the page's language (Zakon Text or DejaVu Sans) instead of a fixed font; requires @openlibsdev/font-forge 1.0.1.
- jsPDF updated from 2.5.2 to 4.2.1: the older version and its DOMPurify have known vulnerabilities (npm audit). The browser API is the same, nothing changes in your code.

## 1.0.0

First release as a separate package (ES module) on npm and GitHub.

Documentation: https://openlibs.dev/en/lib/diagram-editor/
