/*!
 * diagram-editor — diagrams as data: shapes of several notations (general, flowchart,
 * UML, ER, BPMN, network), connectors that stay attached to shapes, containers
 * (frames, pools), pictures, groups, pages, tree layout, and drawing of the same
 * data to SVG and to a canvas.
 *
 * A diagram is a plain object (JSON):
 *   { version, page: { background, transparent, grid, snap, gridSize, padding, image? },
 *   (a new page is transparent: it is seen on the surface the page shows it on, see setTheme),
 *   page.image (optional): a picture under the drawing, over the background color: { src, fit: cover|contain|stretch|tile, opacity, w, h }
 *   (w, h: the picture's own size, used by "tile"; the picture fills the export area),
 *     nodes: [{ id, type, x, y, w, h, rot, group, text, fill, opacity, stroke, strokeWidth, dash,
 *               textColor, fontSize, family, bold, italic, align, src }],
 *     edges: [{ id, from, to, fromSide, toSide, kind, startArrow, endArrow,
 *               stroke, strokeWidth, dash, text, textColor, fontSize, family, bold, italic }] }
 * A color (fill, stroke, textColor) is "#rrggbb", "none" or "auto": "auto" (what a new item starts with) is chosen to
 * read on what is behind it: dark lines and text and white shapes on a light page, light lines and text and shapes a
 * little lighter than the page on a dark one; a text inside a filled shape reads on that fill (see setTheme, colorsOf).
 * x, y, w, h is the box of the node as it is seen; rot (0 | 90 | 180 | 270) turns the
 * outline inside that box, the text stays upright. group: nodes with the same value
 * are selected together. src: the picture of an "image" node (a data: URL).
 * An edge end (from / to) is a node id or a free point { x, y }; fromSide / toSide
 * is "auto" (the side facing the other end) or "top" | "right" | "bottom" | "left".
 * The order of nodes is the drawing order (last on top).
 * An edge may have points: bends set by hand, the line passes through them (at right angles for "elbow"); dots:
 * "auto" | "on" | "off" for the junction dots at its ends (page.junctions switches the automatic ones).
 * Electrical and logic symbols have pins: an edge end attaches to pin number fromPin / toPin (-1: chosen automatically,
 * the pin facing the other end). Their wires have no arrows.
 * A project is several diagrams: { version, pages: [{ name, diagram }], current }.
 *
 *   import DiagramEditor from "@openlibsdev/diagram-editor";
 *   const d = DiagramEditor.createDiagram();
 *   const a = DiagramEditor.addNode(d, "terminator", 40, 40, { text: "Start" });
 *   const b = DiagramEditor.addNode(d, "rect", 40, 160, { text: "Step" });
 *   DiagramEditor.addEdge(d, a.id, b.id);
 *   DiagramEditor.setTheme({ surface: "#212529" });   // a dark page: "auto" colors and a transparent page follow it
 *   const svg = DiagramEditor.toSVG(d);               // a string
 *   const canvas = DiagramEditor.toCanvas(d, { scale: 2 });
 *
 * Drawing goes through one list of primitives (paths as SVG path data, text lines,
 * pictures): primitives(diagram) -> toSVG() writes them as elements, toCanvas()
 * draws them with Path2D. So the screen, SVG and PNG always agree.
 *
 * No interface texts here: the page (diagram-editor_ui.js) owns them.
 * Text is measured with a canvas, so the library needs a browser.
 *
 * Import map:
 *   "font-forge"   font families for the page's "text and font" block (textFontData)
 *   "image-forge"  the named colors of the site's color picker (passed through), and
 *                  encode() for GIF / TIFF / BMP (ImageMagick, loaded when first used)
 *   "jspdf"        only for PDF, loaded when it is first needed
 *
 * License: MIT.
 *
 * Live demo:     https://openlibs.dev/en/app/diagram-editor/
 * Documentation: https://openlibs.dev/en/lib/diagram-editor/
 * Source:        https://github.com/OpenLibsDev/diagram-editor
 */
import { textFontData } from "@openlibsdev/font-forge";
import { listNamedColors, namedColorTexts, findNamedColor, encode as forgeEncode } from "@openlibsdev/image-forge";

const APP = { name: "Diagram-Editor", version: "1.1.0", created: "2026-11-14" };

/* ===== shapes ===== */
const r2 = (n) => Math.round(n * 100) / 100;
const P = (...a) => a.map((v) => (typeof v === "number" ? r2(v) : v)).join(" ");      // path data from numbers and letters
const rectPath = (x, y, w, h) => P("M", x, y, "H", x + w, "V", y + h, "H", x, "Z");
const roundRect = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); return P("M", x + r, y, "H", x + w - r, "A", r, r, 0, 0, 1, x + w, y + r, "V", y + h - r, "A", r, r, 0, 0, 1, x + w - r, y + h, "H", x + r, "A", r, r, 0, 0, 1, x, y + h - r, "V", y + r, "A", r, r, 0, 0, 1, x + r, y, "Z"); };
const ellipsePath = (cx, cy, rx, ry) => P("M", cx - rx, cy, "A", rx, ry, 0, 1, 1, cx + rx, cy, "A", rx, ry, 0, 1, 1, cx - rx, cy, "Z");
const poly = (pts) => "M" + pts.map((p) => r2(p[0]) + " " + r2(p[1])).join("L") + "Z";
const line = (...pts) => "M" + pts.map((p) => r2(p[0]) + " " + r2(p[1])).join("L");
const BAND = 28;                                                                       // title band of a container
/* Path data scaled from a design box to the node's box: absolute commands M L H V Q C A Z only. */
function scalePath(d, sx, sy) {
    const out = [], tok = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
    let cmd = "", args = [];
    const flush = () => {
        if (!cmd) return;
        const n = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, A: 7, Z: 0 }[cmd];
        if (!n) { out.push(cmd); return; }
        for (let i = 0; i + n <= args.length; i += n) {
            const a = args.slice(i, i + n).map(Number);
            if (cmd === "H") out.push("H" + r2(a[0] * sx));
            else if (cmd === "V") out.push("V" + r2(a[0] * sy));
            else if (cmd === "A") out.push("A" + [r2(a[0] * sx), r2(a[1] * sy), a[2], a[3], a[4], r2(a[5] * sx), r2(a[6] * sy)].join(" "));
            else out.push((i && cmd === "M" ? "L" : cmd) + a.map((v, k) => r2(k % 2 ? v * sy : v * sx)).join(" "));
        }
    };
    tok.forEach((t) => { if (/[A-Za-z]/.test(t)) { flush(); cmd = t.toUpperCase(); args = []; } else args.push(t); });
    flush();
    return out.join("");
}
/* An electrical or logic symbol: drawn in a W x H design box. o: { body (closed outline, filled), lines (not filled),
   solid (filled with the line color), pins [[x, y, side], ...] (default: the middle of the left and right sides),
   glyphs [[text, x, y, size, anchor]] (letters inside the symbol: "&", "≥1", pin numbers; they stay upright),
   label: "auto" (above when horizontal, right when turned; the default), "above" or "below" }. */
function EL(W, H, o) {
    const sc = (str) => (str ? (w, h) => scalePath(str, w / W, h / H) : undefined);
    const pins = o.pins || [[0, H / 2, "left"], [W, H / 2, "right"]];
    return { size: [W, H], inset: [0.05, 0.05, 0.05, 0.05], path: sc(o.body) || (() => ""), extra: sc(o.lines), solid: sc(o.solid),
        pins: (w, h) => pins.map((p) => [p[0] * w / W, p[1] * h / H, p[2]]), label: o.label || "auto", electric: true,
        glyphs: o.glyphs ? (w, h) => o.glyphs.map((g) => [g[0], g[1] * w / W, g[2] * h / H, g[3] * Math.min(w / W, h / H), g[4] || "middle"]) : undefined };
}
const electricShape = (W, H, o) => EL(W, H, o);
const LEADS = (W, H, a) => `M0 ${H / 2}H${a}M${W - a} ${H / 2}H${W}`;
/* A chip (DIP) with n pins: pins 1..n/2 down the left side, the rest up the right side, 20 px apart, numbered. */
function CHIP(n) {
    const k = n / 2, H = k * 20, pins = [], glyphs = [];
    let lines = "";
    for (let i = 0; i < k; i++) { const y = 10 + i * 20; pins.push([0, y, "left"]); lines += `M0 ${y}H15`; glyphs.push([String(i + 1), 18, y, 8, "start"]); }
    for (let i = 0; i < k; i++) { const y = H - 10 - i * 20; pins.push([80, y, "right"]); lines += `M65 ${y}H80`; glyphs.push([String(k + i + 1), 62, y, 8, "end"]); }
    return EL(80, H, { body: `M15 0H35A5 5 0 0 0 45 0H65V${H}H15Z`, lines: lines, pins: pins, glyphs: glyphs, label: "above" });
}
const IEC_IN = "M0 20H20M0 40H20", BUBBLE = (x, y) => `M${x - 4} ${y}A4 4 0 1 1 ${x + 4} ${y}A4 4 0 1 1 ${x - 4} ${y}`;
const GATE2 = [[0, 20, "left"], [0, 40, "left"], [80, 30, "right"]];
/* Each shape, drawn in its own box (0..w, 0..h):
     path(w, h)   the outline: filled with the node's fill, stroked with its line
     extra(w, h)  lines drawn over it, not filled        solid(w, h)  parts filled with the line color
     inset        the part of the box kept free of text [left, top, right, bottom], as fractions
     size         the default [w, h]                     anchors(w, h) where connectors attach, when not the middle of a side
     label: "below"   the text goes under the shape (pictograms)      text: "class"  text in compartments (lines "--" divide)
     plain        no outline at all (text)               container: "top" | "left"  a frame with a title band; only the band is filled
     image        a picture                              thick     the outline is this many times the line width
     fixed        cannot be rotated */
const S = (size, inset, path, more) => Object.assign({ size: size, inset: inset, path: path }, more);
const std = [0.06, 0.08, 0.06, 0.08];
const cyl = (w, h) => r2(Math.min(h * 0.16, 16));
const gateway = (w, h) => poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
const SHAPES = {
    // ----- general -----
    rect: S([140, 70], std, (w, h) => rectPath(0, 0, w, h)),
    rounded: S([140, 70], [0.07, 0.08, 0.07, 0.08], (w, h) => roundRect(0, 0, w, h, 14)),
    terminator: S([140, 56], [0.14, 0.08, 0.14, 0.08], (w, h) => roundRect(0, 0, w, h, h / 2)),
    ellipse: S([130, 80], [0.16, 0.16, 0.16, 0.16], (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2)),
    circle: S([80, 80], [0.16, 0.16, 0.16, 0.16], (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2)),
    diamond: S([140, 90], [0.24, 0.24, 0.24, 0.24], gateway),
    parallelogram: S([150, 70], [0.18, 0.08, 0.18, 0.08], (w, h) => { const s = Math.min(w * 0.2, h * 0.5); return poly([[s, 0], [w, 0], [w - s, h], [0, h]]); },
        { anchors: (w, h) => { const s = Math.min(w * 0.2, h * 0.5) / 2; return { left: [s, h / 2], right: [w - s, h / 2] }; } }),
    trapezoid: S([150, 70], [0.2, 0.08, 0.2, 0.08], (w, h) => { const s = Math.min(w * 0.18, h * 0.5); return poly([[s, 0], [w - s, 0], [w, h], [0, h]]); },
        { anchors: (w, h) => { const s = Math.min(w * 0.18, h * 0.5) / 2; return { left: [s, h / 2], right: [w - s, h / 2] }; } }),
    hexagon: S([150, 76], [0.18, 0.08, 0.18, 0.08], (w, h) => { const s = Math.min(w * 0.2, h / 2); return poly([[s, 0], [w - s, 0], [w, h / 2], [w - s, h], [s, h], [0, h / 2]]); }),
    pentagon: S([110, 100], [0.2, 0.3, 0.2, 0.1], (w, h) => poly([[w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]])),
    triangle: S([130, 100], [0.26, 0.42, 0.26, 0.06], (w, h) => poly([[w / 2, 0], [w, h], [0, h]]), { anchors: (w, h) => ({ left: [w / 4, h / 2], right: [w * 0.75, h / 2] }) }),
    star: S([110, 105], [0.3, 0.36, 0.3, 0.3], (w, h) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.4 : 1; p.push([w / 2 + Math.cos(a) * r * w / 2, h * 0.525 + Math.sin(a) * r * h * 0.525]); } return poly(p); }),
    arrowRight: S([150, 70], [0.06, 0.3, 0.26, 0.3], (w, h) => { const s = Math.min(w * 0.4, h * 0.6); return poly([[0, h * 0.25], [w - s, h * 0.25], [w - s, 0], [w, h / 2], [w - s, h], [w - s, h * 0.75], [0, h * 0.75]]); }),
    arrowBoth: S([160, 70], [0.22, 0.3, 0.22, 0.3], (w, h) => { const s = Math.min(w * 0.3, h * 0.6); return poly([[0, h / 2], [s, 0], [s, h * 0.25], [w - s, h * 0.25], [w - s, 0], [w, h / 2], [w - s, h], [w - s, h * 0.75], [s, h * 0.75], [s, h]]); }),
    callout: S([160, 100], [0.06, 0.06, 0.06, 0.3], (w, h) => { const b = h * 0.78, r = Math.min(12, w / 4, b / 2); return P("M", r, 0, "H", w - r, "A", r, r, 0, 0, 1, w, r, "V", b - r, "A", r, r, 0, 0, 1, w - r, b, "H", w * 0.42, "L", w * 0.2, h, "L", w * 0.26, b, "H", r, "A", r, r, 0, 0, 1, 0, b - r, "V", r, "A", r, r, 0, 0, 1, r, 0, "Z"); }),
    cloud: S([160, 100], [0.18, 0.26, 0.18, 0.2], (w, h) => P("M", w * 0.25, h * 0.85, "C", w * 0.02, h * 0.85, 0, h * 0.48, w * 0.2, h * 0.44, "C", w * 0.16, h * 0.12, w * 0.46, 0, w * 0.56, h * 0.24, "C", w * 0.7, h * 0.06, w * 0.92, h * 0.2, w * 0.84, h * 0.46, "C", w * 1.02, h * 0.5, w * 1.0, h * 0.85, w * 0.78, h * 0.85, "Z")),
    cylinder: S([120, 96], [0.08, 0.3, 0.08, 0.1], (w, h) => { const ry = cyl(w, h); return P("M", 0, ry, "A", w / 2, ry, 0, 0, 1, w, ry, "V", h - ry, "A", w / 2, ry, 0, 0, 1, 0, h - ry, "Z"); },
        { extra: (w, h) => { const ry = cyl(w, h); return P("M", 0, ry, "A", w / 2, ry, 0, 0, 0, w, ry); } }),
    document: S([140, 90], [0.06, 0.08, 0.06, 0.2], (w, h) => { const d = Math.min(h * 0.14, 14); return P("M", 0, 0, "H", w, "V", h - d, "C", w * 0.75, h - 2.4 * d, w * 0.25, h + 0.4 * d, 0, h - d, "Z"); }),
    note: S([140, 90], [0.07, 0.08, 0.07, 0.08], (w, h) => { const f = Math.min(18, w / 3, h / 3); return poly([[0, 0], [w - f, 0], [w, f], [w, h], [0, h]]); },
        { extra: (w, h) => { const f = Math.min(18, w / 3, h / 3); return line([w - f, 0], [w - f, f], [w, f]); } }),
    text: S([140, 40], [0.02, 0.02, 0.02, 0.02], () => "", { plain: true }),
    image: S([200, 140], std, (w, h) => rectPath(0, 0, w, h), { image: true }),
    frame: S([340, 240], [0.02, 0, 0.02, 0], (w, h) => rectPath(0, 0, w, h), { container: "top", fixed: true }),
    // ----- flowchart -----
    predefined: S([140, 70], [0.16, 0.08, 0.16, 0.08], (w, h) => rectPath(0, 0, w, h), { extra: (w, h) => { const s = Math.min(14, w * 0.1); return line([s, 0], [s, h]) + line([w - s, 0], [w - s, h]); } }),
    manualInput: S([140, 70], [0.06, 0.28, 0.06, 0.08], (w, h) => poly([[0, h * 0.28], [w, 0], [w, h], [0, h]]), { anchors: (w, h) => ({ top: [w / 2, h * 0.14] }) }),
    manualOp: S([150, 70], [0.2, 0.08, 0.2, 0.08], (w, h) => { const s = Math.min(w * 0.18, h * 0.5); return poly([[0, 0], [w, 0], [w - s, h], [s, h]]); },
        { anchors: (w, h) => { const s = Math.min(w * 0.18, h * 0.5) / 2; return { left: [s, h / 2], right: [w - s, h / 2] }; } }),
    delay: S([130, 70], [0.06, 0.08, 0.26, 0.08], (w, h) => { const r = Math.min(h / 2, w / 2); return P("M", 0, 0, "H", w - r, "A", r, h / 2, 0, 0, 1, w - r, h, "H", 0, "Z"); }),
    display: S([150, 70], [0.18, 0.08, 0.2, 0.08], (w, h) => { const s = w * 0.16, r = Math.min(h / 2, w * 0.2); return P("M", s, 0, "H", w - r, "A", r, h / 2, 0, 0, 1, w - r, h, "H", s, "L", 0, h / 2, "Z"); }),
    storedData: S([150, 70], [0.16, 0.08, 0.16, 0.08], (w, h) => { const r = Math.min(w * 0.12, 18); return P("M", r, 0, "H", w, "A", r, h / 2, 0, 0, 0, w, h, "H", r, "A", r, h / 2, 0, 0, 1, r, 0, "Z"); },
        { anchors: (w, h) => ({ right: [w - Math.min(w * 0.12, 18), h / 2] }) }),
    offPage: S([90, 90], [0.1, 0.06, 0.1, 0.34], (w, h) => poly([[0, 0], [w, 0], [w, h * 0.62], [w / 2, h], [0, h * 0.62]])),
    dataStore: S([150, 60], std, (w, h) => rectPath(0, 0, w, h), { noStroke: true, extra: (w, h) => line([w, 0], [0, 0], [0, h], [w, h]) }),
    orNode: S([70, 70], [0.3, 0.3, 0.3, 0.3], (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { extra: (w, h) => line([w / 2, 0], [w / 2, h]) + line([0, h / 2], [w, h / 2]) }),
    // ----- UML -----
    umlClass: S([180, 130], [0.04, 0, 0.04, 0], (w, h) => rectPath(0, 0, w, h), { text: "class", fixed: true }),
    umlActor: S([50, 80], std, (w, h) => ellipsePath(w / 2, h * 0.14, Math.min(w * 0.26, h * 0.14), h * 0.14),
        { label: "below", extra: (w, h) => line([w / 2, h * 0.28], [w / 2, h * 0.64]) + line([0, h * 0.42], [w, h * 0.42]) + line([w * 0.08, h], [w / 2, h * 0.64], [w * 0.92, h]) }),
    umlPackage: S([170, 110], [0.05, 0.26, 0.05, 0.06], (w, h) => { const t = Math.min(22, h * 0.25), tw = w * 0.42; return P("M", 0, 0, "H", tw, "V", t, "H", w, "V", h, "H", 0, "Z"); },
        { extra: (w, h) => line([0, Math.min(22, h * 0.25)], [w * 0.42, Math.min(22, h * 0.25)]), anchors: (w, h) => ({ top: [w / 2, Math.min(22, h * 0.25)] }) }),
    umlComponent: S([160, 80], [0.16, 0.08, 0.06, 0.08], (w, h) => rectPath(w * 0.08, 0, w * 0.92, h),
        { extra: (w, h) => rectPath(0, h * 0.2, w * 0.16, h * 0.18) + rectPath(0, h * 0.62, w * 0.16, h * 0.18) }),
    umlState: S([140, 64], [0.08, 0.08, 0.08, 0.08], (w, h) => roundRect(0, 0, w, h, 22)),
    umlInitial: S([30, 30], std, () => "", { solid: (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), label: "below" }),
    umlFinal: S([34, 34], std, (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { solid: (w, h) => ellipsePath(w / 2, h / 2, w * 0.3, h * 0.3), label: "below" }),
    umlFork: S([160, 10], std, () => "", { solid: (w, h) => rectPath(0, 0, w, h) }),
    umlLifeline: S([120, 280], [0.05, 0.02, 0.05, 0.86], (w, h) => rectPath(0, 0, w, Math.min(40, h * 0.3)), { extraDash: [6, 5], extra: (w, h) => line([w / 2, Math.min(40, h * 0.3)], [w / 2, h]), fixed: true,
        textBox: (w, h) => [0, 0, w, Math.min(40, h * 0.3)] }),
    // ----- ER -----
    erWeakEntity: S([150, 70], [0.1, 0.14, 0.1, 0.14], (w, h) => rectPath(0, 0, w, h), { extra: (w, h) => rectPath(5, 5, w - 10, h - 10) }),
    erKey: S([130, 70], [0.16, 0.16, 0.16, 0.16], (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { underline: true }),
    erMulti: S([130, 70], [0.2, 0.2, 0.2, 0.2], (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { extra: (w, h) => ellipsePath(w / 2, h / 2, w / 2 - 5, h / 2 - 5) }),
    erWeakRel: S([150, 90], [0.26, 0.26, 0.26, 0.26], gateway, { extra: (w, h) => poly([[w / 2, 7], [w - 11, h / 2], [w / 2, h - 7], [11, h / 2]]) }),
    // ----- BPMN -----
    bpmnStart: S([44, 44], std, (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { label: "below" }),
    bpmnInter: S([44, 44], std, (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { label: "below", extra: (w, h) => ellipsePath(w / 2, h / 2, w / 2 - 4, h / 2 - 4) }),
    bpmnEnd: S([44, 44], std, (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { label: "below", thick: 2.5 }),
    bpmnTask: S([140, 76], [0.07, 0.08, 0.07, 0.08], (w, h) => roundRect(0, 0, w, h, 10)),
    bpmnSub: S([150, 90], [0.07, 0.08, 0.07, 0.24], (w, h) => roundRect(0, 0, w, h, 10),
        { extra: (w, h) => { const s = 14, x = w / 2 - s / 2, y = h - s - 3; return rectPath(x, y, s, s) + line([x + 3, y + s / 2], [x + s - 3, y + s / 2]) + line([x + s / 2, y + 3], [x + s / 2, y + s - 3]); } }),
    bpmnGateX: S([56, 56], std, gateway, { label: "below", extra: (w, h) => line([w * 0.36, h * 0.36], [w * 0.64, h * 0.64]) + line([w * 0.64, h * 0.36], [w * 0.36, h * 0.64]) }),
    bpmnGatePlus: S([56, 56], std, gateway, { label: "below", extra: (w, h) => line([w / 2, h * 0.28], [w / 2, h * 0.72]) + line([w * 0.28, h / 2], [w * 0.72, h / 2]) }),
    bpmnGateO: S([56, 56], std, gateway, { label: "below", extra: (w, h) => ellipsePath(w / 2, h / 2, w * 0.2, h * 0.2) }),
    bpmnData: S([60, 76], std, (w, h) => { const f = Math.min(16, w / 3); return poly([[0, 0], [w - f, 0], [w, f], [w, h], [0, h]]); }, { label: "below", extra: (w, h) => { const f = Math.min(16, w / 3); return line([w - f, 0], [w - f, f], [w, f]); } }),
    bpmnStore: S([70, 64], std, (w, h) => { const ry = cyl(w, h); return P("M", 0, ry, "A", w / 2, ry, 0, 0, 1, w, ry, "V", h - ry, "A", w / 2, ry, 0, 0, 1, 0, h - ry, "Z"); },
        { label: "below", extra: (w, h) => { const ry = cyl(w, h); return [0, 5, 10].map((o) => P("M", 0, ry + o, "A", w / 2, ry, 0, 0, 0, w, ry + o)).join(""); } }),
    bpmnNote: S([150, 60], [0.08, 0.06, 0.02, 0.06], () => "", { extra: (w, h) => line([Math.min(14, w * 0.15), 0], [0, 0], [0, h], [Math.min(14, w * 0.15), h]), align: "left" }),
    pool: S([620, 200], [0, 0.02, 0, 0.02], (w, h) => rectPath(0, 0, w, h), { container: "left", fixed: true }),
    // ----- network -----
    netServer: S([60, 84], std, (w, h) => roundRect(0, 0, w, h, 5), { label: "below", extra: (w, h) => [0.2, 0.42, 0.64].map((f) => line([w * 0.18, h * f], [w * 0.82, h * f])).join(""), solid: (w, h) => ellipsePath(w * 0.28, h * 0.84, 2.4, 2.4) }),
    netPc: S([80, 68], std, (w, h) => roundRect(0, 0, w, h * 0.7, 4), { label: "below", extra: (w, h) => line([w * 0.5, h * 0.7], [w * 0.5, h * 0.92]) + line([w * 0.26, h * 0.96], [w * 0.74, h * 0.96]) }),
    netLaptop: S([92, 60], std, (w, h) => roundRect(w * 0.14, 0, w * 0.72, h * 0.72, 4), { label: "below", extra: (w, h) => poly([[w * 0.08, h * 0.78], [w * 0.92, h * 0.78], [w, h], [0, h]]) }),
    netPhone: S([40, 72], std, (w, h) => roundRect(0, 0, w, h, 7), { label: "below", extra: (w, h) => line([w * 0.36, h * 0.9], [w * 0.64, h * 0.9]) }),
    netRouter: S([92, 50], std, (w, h) => roundRect(0, h * 0.4, w, h * 0.6, 6), { label: "below", extra: (w, h) => line([w * 0.22, h * 0.4], [w * 0.14, 0]) + line([w * 0.78, h * 0.4], [w * 0.86, 0]),
        solid: (w, h) => [0.22, 0.4, 0.58].map((f) => ellipsePath(w * f, h * 0.7, 2.6, 2.6)).join(""), anchors: (w, h) => ({ top: [w / 2, h * 0.4] }) }),
    netSwitch: S([100, 40], std, (w, h) => roundRect(0, 0, w, h, 5), { label: "below", extra: (w, h) => [0.14, 0.3, 0.46, 0.62, 0.78].map((f) => rectPath(w * f, h * 0.36, w * 0.08, h * 0.28)).join("") }),
    netFirewall: S([84, 64], std, (w, h) => rectPath(0, 0, w, h), { label: "below", extra: (w, h) => line([0, h / 3], [w, h / 3]) + line([0, h * 2 / 3], [w, h * 2 / 3]) + line([w / 3, 0], [w / 3, h / 3]) + line([w * 2 / 3, 0], [w * 2 / 3, h / 3]) +
        line([w / 6, h / 3], [w / 6, h * 2 / 3]) + line([w / 2, h / 3], [w / 2, h * 2 / 3]) + line([w * 5 / 6, h / 3], [w * 5 / 6, h * 2 / 3]) + line([w / 3, h * 2 / 3], [w / 3, h]) + line([w * 2 / 3, h * 2 / 3], [w * 2 / 3, h]) }),
    netCloud: S([120, 76], std, (w, h) => SHAPES.cloud.path(w, h), { label: "below" }),
    netGlobe: S([64, 64], std, (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), { label: "below", extra: (w, h) => ellipsePath(w / 2, h / 2, w * 0.2, h / 2) + line([0, h / 2], [w, h / 2]) + P("M", w * 0.07, h * 0.25, "Q", w / 2, h * 0.36, w * 0.93, h * 0.25) + P("M", w * 0.07, h * 0.75, "Q", w / 2, h * 0.64, w * 0.93, h * 0.75) }),
    netPrinter: S([84, 66], std, (w, h) => roundRect(0, h * 0.3, w, h * 0.46, 5), { label: "below", extra: (w, h) => rectPath(w * 0.2, 0, w * 0.6, h * 0.3) + rectPath(w * 0.2, h * 0.6, w * 0.6, h * 0.4) }),
    netUser: S([56, 68], std, (w, h) => ellipsePath(w / 2, h * 0.24, w * 0.24, h * 0.24) + P("M", 0, h, "C", 0, h * 0.5, w, h * 0.5, w, h, "Z"), { label: "below" }),
    netDb: S([64, 72], std, (w, h) => SHAPES.cylinder.path(w, h), { label: "below", extra: (w, h) => SHAPES.cylinder.extra(w, h) }),
    // ----- electrical (IEC style; drawn in a design box and scaled; connectors attach to the pins) -----
    elResistor: EL(80, 20, { body: "M20 2H60V18H20Z", lines: LEADS(80, 20, 20) }),
    elResistorUS: EL(80, 20, { lines: LEADS(80, 20, 20) + "M20 10L23 3L30 17L37 3L43 17L50 3L57 17L60 10" }),
    elPot: EL(80, 40, { body: "M20 22H60V38H20Z", lines: "M0 30H20M60 30H80M40 0V15", solid: "M35 14L45 14L40 21Z", pins: [[0, 30, "left"], [80, 30, "right"], [40, 0, "top"]] }),
    elCapacitor: EL(60, 40, { lines: "M0 20H26M34 20H60M26 4V36M34 4V36" }),
    elCapPolar: EL(60, 40, { lines: "M0 20H26M36 20H60M26 4V36M38 4Q31 20 38 36M15 7H21M18 4V10" }),
    elInductor: EL(80, 20, { lines: LEADS(80, 20, 20) + "M20 14A5 5 0 0 1 30 14A5 5 0 0 1 40 14A5 5 0 0 1 50 14A5 5 0 0 1 60 14" }),
    elDiode: EL(60, 40, { body: "M20 8L20 32L42 20Z", lines: "M0 20H20M42 20H60M42 8V32" }),
    elLed: EL(60, 40, { body: "M20 10L20 30L40 20Z", lines: "M0 20H20M40 20H60M40 10V30M30 8L37 1M36 12L43 5", solid: "M39 -1L33 1L37 5ZM45 3L39 5L43 9Z" }),
    elZener: EL(60, 40, { body: "M20 8L20 32L42 20Z", lines: "M0 20H20M42 20H60M36 32L42 32L42 8L48 8" }),
    elBattery: EL(60, 40, { lines: "M0 20H26M34 20H60M26 4V36M14 7H20M17 4V10", solid: "M32 12H37V28H32Z" }),
    elDcSource: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M20 20H26M23 17V23M34 20H40" }),
    elAcSource: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M21 20Q25.5 10 30 20Q34.5 30 39 20" }),
    elCurrentSource: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M20 20H36", solid: "M40 20L34 16L34 24Z" }),
    elGround: EL(40, 30, { lines: "M20 0V14M6 14H34M11 20H29M16 26H24", pins: [[20, 0, "top"]], label: "below" }),
    elVcc: EL(40, 30, { lines: "M20 30V8M8 8H32", pins: [[20, 30, "bottom"]], label: "above" }),
    elSwitch: EL(80, 40, { lines: "M0 20H17M63 20H80M20 20L58 8M17 20A3 3 0 1 1 23 20A3 3 0 1 1 17 20M57 20A3 3 0 1 1 63 20A3 3 0 1 1 57 20" }),
    elPushButton: EL(80, 40, { lines: "M0 30H17M63 30H80M17 30A3 3 0 1 1 23 30A3 3 0 1 1 17 30M57 30A3 3 0 1 1 63 30A3 3 0 1 1 57 30M16 20H64M40 20V6M32 6H48", pins: [[0, 30, "left"], [80, 30, "right"]] }),
    elLamp: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M18.7 8.7L41.3 31.3M41.3 8.7L18.7 31.3" }),
    elFuse: EL(80, 20, { body: "M20 4H60V16H20Z", lines: "M0 10H80" }),
    elNpn: EL(60, 60, { body: "M10 30A24 24 0 1 1 58 30A24 24 0 1 1 10 30Z", lines: "M0 30H24M24 16V44M24 24L40 12V0M24 36L40 48V60", solid: "M40 48L31 46L36 40Z", pins: [[0, 30, "left"], [40, 0, "top"], [40, 60, "bottom"]], label: "right" }),
    elPnp: EL(60, 60, { body: "M10 30A24 24 0 1 1 58 30A24 24 0 1 1 10 30Z", lines: "M0 30H24M24 16V44M24 24L40 12V0M24 36L40 48V60", solid: "M25 37L34 38L29 44Z", pins: [[0, 30, "left"], [40, 0, "top"], [40, 60, "bottom"]], label: "right" }),
    elMosfet: EL(60, 60, { lines: "M0 40H18M18 20V40M24 18V24M24 27V33M24 36V42M24 21H40V0M24 39H40V60M24 30H40V39", solid: "M25 30L32 26L32 34Z", pins: [[0, 40, "left"], [40, 0, "top"], [40, 60, "bottom"]], label: "right" }),
    elOpAmp: EL(80, 60, { body: "M14 4L14 56L70 30Z", lines: "M0 20H14M0 40H14M70 30H80M18 20H26M18 40H26M22 36V44", pins: [[0, 20, "left"], [0, 40, "left"], [80, 30, "right"]] }),
    elTransformer: EL(80, 80, { lines: "M0 10H24M0 70H24M56 10H80M56 70H80M24 10A7.5 7.5 0 0 1 24 25A7.5 7.5 0 0 1 24 40A7.5 7.5 0 0 1 24 55A7.5 7.5 0 0 1 24 70M56 10A7.5 7.5 0 0 0 56 25A7.5 7.5 0 0 0 56 40A7.5 7.5 0 0 0 56 55A7.5 7.5 0 0 0 56 70M37 8V72M43 8V72",
        pins: [[0, 10, "left"], [0, 70, "left"], [80, 10, "right"], [80, 70, "right"]] }),
    elMotor: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M23 27V13L30 21L37 13V27" }),
    elVoltmeter: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M24 12L30 28L36 12" }),
    elAmmeter: EL(60, 40, { body: "M14 20A16 16 0 1 1 46 20A16 16 0 1 1 14 20Z", lines: "M0 20H14M46 20H60M24 28L30 12L36 28M26.3 22H33.7" }),
    elSpeaker: EL(50, 40, { body: "M14 12H22V28H14ZM22 12L34 2V38L22 28Z", lines: "M0 10H8V16H14M0 30H8V24H14", pins: [[0, 10, "left"], [0, 30, "left"]] }),
    elAntenna: EL(40, 40, { lines: "M20 40V4M8 4L20 18L32 4M8 4H32", pins: [[20, 40, "bottom"]], label: "auto" }),
    elJunction: EL(10, 10, { solid: "M1 5A4 4 0 1 1 9 5A4 4 0 1 1 1 5Z", pins: [[5, 5, "top"], [5, 5, "right"], [5, 5, "bottom"], [5, 5, "left"]], label: "above" }),
    elTerminal: EL(10, 10, { body: "M1 5A4 4 0 1 1 9 5A4 4 0 1 1 1 5Z", pins: [[5, 5, "top"], [5, 5, "right"], [5, 5, "bottom"], [5, 5, "left"]], label: "above" }),
    elRelay: EL(100, 80, { body: "M10 25H30V55H10Z", lines: "M20 0V25M20 55V80M70 0V25H62M70 80V56L59 27M33 40H37M41 40H45M49 40H53M57 40H61",
        pins: [[20, 0, "top"], [20, 80, "bottom"], [70, 0, "top"], [70, 80, "bottom"]] }),
    elRelayCoil: EL(60, 40, { body: "M20 8H40V32H20Z", lines: "M0 20H20M40 20H60" }),
    elContactNO: EL(80, 40, { lines: "M0 20H20L56 8M60 20H80M60 20V10" }),
    elContactNC: EL(80, 40, { lines: "M0 20H20L64 10M58 20H80M58 20V4H64" }),
    elSwitchSpdt: EL(80, 40, { lines: "M0 20H17M63 10H80M63 30H80M20 20L57 12M17 20A3 3 0 1 1 23 20A3 3 0 1 1 17 20M57 10A3 3 0 1 1 63 10A3 3 0 1 1 57 10M57 30A3 3 0 1 1 63 30A3 3 0 1 1 57 30",
        pins: [[0, 20, "left"], [80, 10, "right"], [80, 30, "right"]] }),
    elCrystal: EL(60, 40, { body: "M25 6H35V34H25Z", lines: "M0 20H20M40 20H60M20 8V32M40 8V32" }),
    elThyristor: EL(60, 40, { body: "M20 8L20 32L42 20Z", lines: "M0 20H20M42 20H60M42 8V32M42 27L50 33V40", pins: [[0, 20, "left"], [60, 20, "right"], [50, 40, "bottom"]] }),
    elTriac: EL(60, 40, { body: "M22 4L22 20L38 12ZM38 20L38 36L22 28Z", lines: "M0 20H22M38 20H60M22 2V38M38 2V38M38 32L50 36V40", pins: [[0, 20, "left"], [60, 20, "right"], [50, 40, "bottom"]] }),
    elPhotodiode: EL(60, 40, { body: "M20 10L20 30L40 20Z", lines: "M0 20H20M40 20H60M40 10V30M6 0L14 8M15 0L23 8", solid: "M16 10L10 8L14 4ZM25 10L19 8L23 4Z" }),
    elPhototransistor: EL(60, 60, { body: "M10 30A24 24 0 1 1 58 30A24 24 0 1 1 10 30Z", lines: "M24 16V44M24 24L40 12V0M24 36L40 48V60M0 8L12 20M8 2L20 14", solid: "M40 48L31 46L36 40ZM14 22L8 20L12 16ZM22 16L16 14L20 10Z",
        pins: [[40, 0, "top"], [40, 60, "bottom"]], label: "right" }),
    elOptocoupler: EL(100, 60, { body: "M5 2H95V58H5Z", lines: "M0 10H25V22M0 50H25V38M17 38H33M17 22H33L25 37ZM36 26H48M36 34H48M62 18V42M62 24L78 14V10H100M62 36L78 46V50H100",
        solid: "M50 26L44 23V29ZM50 34L44 31V37ZM78 46L70 45L74 39Z", pins: [[0, 10, "left"], [0, 50, "left"], [100, 10, "right"], [100, 50, "right"]] }),
    elLdr: EL(80, 40, { body: "M20 22H60V38H20Z", lines: "M0 30H20M60 30H80M22 2L31 11M34 2L43 11", solid: "M33 13L27 11L31 7ZM45 13L39 11L43 7Z", pins: [[0, 30, "left"], [80, 30, "right"]] }),
    elThermistor: EL(80, 40, { body: "M20 12H60V28H20Z", lines: "M0 20H20M60 20H80M8 36H16L64 4" }),
    elCapVar: EL(60, 40, { lines: "M0 20H26M34 20H60M26 4V36M34 4V36M14 36L44 6", solid: "M48 2L46 10L40 4Z" }),
    elInductorCore: EL(80, 20, { lines: LEADS(80, 20, 20) + "M20 14A5 5 0 0 1 30 14A5 5 0 0 1 40 14A5 5 0 0 1 50 14A5 5 0 0 1 60 14M20 4H60" }),
    elBuzzer: EL(60, 40, { body: "M16 24A14 14 0 0 1 44 24Z", lines: "M0 30H24V24M60 30H36V24", pins: [[0, 30, "left"], [60, 30, "right"]] }),
    elMicrophone: EL(60, 40, { body: "M18 20A12 12 0 1 1 42 20A12 12 0 1 1 18 20Z", lines: "M0 20H18M42 20H60M18 6V34" }),
    elRegulator: EL(80, 40, { body: "M15 0H65V28H15Z", lines: "M0 10H15M65 10H80M40 28V40", pins: [[0, 10, "left"], [80, 10, "right"], [40, 40, "bottom"]],
        glyphs: [["IN", 18, 10, 7, "start"], ["OUT", 62, 10, 7, "end"], ["GND", 40, 22, 7]], label: "above" }),
    elIc8: CHIP(8), elIc14: CHIP(14), elIc16: CHIP(16),
    // ----- logic gates in the IEC rectangle style -----
    lgAndIec: EL(80, 60, { body: "M20 4H60V56H20Z", lines: IEC_IN + "M60 30H80", pins: GATE2, glyphs: [["&", 40, 30, 18]], label: "below" }),
    lgNandIec: EL(80, 60, { body: "M20 4H60V56H20Z", lines: IEC_IN + "M68 30H80" + BUBBLE(64, 30), pins: GATE2, glyphs: [["&", 40, 30, 18]], label: "below" }),
    lgOrIec: EL(80, 60, { body: "M20 4H60V56H20Z", lines: IEC_IN + "M60 30H80", pins: GATE2, glyphs: [["≥1", 40, 30, 16]], label: "below" }),
    lgNorIec: EL(80, 60, { body: "M20 4H60V56H20Z", lines: IEC_IN + "M68 30H80" + BUBBLE(64, 30), pins: GATE2, glyphs: [["≥1", 40, 30, 16]], label: "below" }),
    lgXorIec: EL(80, 60, { body: "M20 4H60V56H20Z", lines: IEC_IN + "M60 30H80", pins: GATE2, glyphs: [["=1", 40, 30, 16]], label: "below" }),
    lgNotIec: EL(80, 40, { body: "M20 4H60V36H20Z", lines: "M0 20H20M68 20H80" + BUBBLE(64, 20), glyphs: [["1", 40, 20, 16]], label: "below" }),
    lgDff: EL(80, 80, { body: "M20 0H60V80H20Z", lines: "M0 20H20M0 60H20M60 20H80M60 60H80M20 54L28 60L20 66M45 50H55",
        pins: [[0, 20, "left"], [0, 60, "left"], [80, 20, "right"], [80, 60, "right"]], glyphs: [["D", 24, 20, 12, "start"], ["Q", 56, 20, 12, "end"], ["Q", 56, 60, 12, "end"]], label: "above" }),
    lgSrLatch: EL(80, 80, { body: "M20 0H60V80H20Z", lines: "M0 20H20M0 60H20M60 20H80M60 60H80M45 50H55",
        pins: [[0, 20, "left"], [0, 60, "left"], [80, 20, "right"], [80, 60, "right"]], glyphs: [["S", 24, 20, 12, "start"], ["R", 24, 60, 12, "start"], ["Q", 56, 20, 12, "end"], ["Q", 56, 60, 12, "end"]], label: "above" }),
    // ----- logic gates (distinctive shapes); inputs on the left, the output on the right -----
    lgAnd: EL(80, 60, { body: "M15 5H40A25 25 0 0 1 40 55H15Z", lines: "M0 20H15M0 40H15M65 30H80", pins: GATE2, label: "below" }),
    lgNand: EL(80, 60, { body: "M15 5H36A25 25 0 0 1 36 55H15Z", lines: "M0 20H15M0 40H15M69 30H80M61 30A4 4 0 1 1 69 30A4 4 0 1 1 61 30", pins: GATE2, label: "below" }),
    lgOr: EL(80, 60, { body: "M12 5Q45 5 65 30Q45 55 12 55Q24 30 12 5Z", lines: "M0 20H19M0 40H19M65 30H80", pins: GATE2, label: "below" }),
    lgNor: EL(80, 60, { body: "M12 5Q42 5 61 30Q42 55 12 55Q24 30 12 5Z", lines: "M0 20H19M0 40H19M69 30H80M61 30A4 4 0 1 1 69 30A4 4 0 1 1 61 30", pins: GATE2, label: "below" }),
    lgXor: EL(80, 60, { body: "M16 5Q47 5 66 30Q47 55 16 55Q28 30 16 5Z", lines: "M0 20H15M0 40H15M66 30H80M8 5Q20 30 8 55", pins: GATE2, label: "below" }),
    lgXnor: EL(80, 60, { body: "M16 5Q44 5 62 30Q44 55 16 55Q28 30 16 5Z", lines: "M0 20H15M0 40H15M70 30H80M8 5Q20 30 8 55M62 30A4 4 0 1 1 70 30A4 4 0 1 1 62 30", pins: GATE2, label: "below" }),
    lgNot: EL(80, 40, { body: "M18 4L18 36L56 20Z", lines: "M0 20H18M64 20H80M56 20A4 4 0 1 1 64 20A4 4 0 1 1 56 20", label: "below" }),
    lgBuffer: EL(80, 40, { body: "M18 4L18 36L60 20Z", lines: "M0 20H18M60 20H80", label: "below" }),
    // ----- logic simulation: an input (0 / 1 by a click), an output lamp, a clock -----
    lgInput: EL(40, 20, { body: "M0 0H28V20H0Z", lines: "M28 10H40M5 14H11V6H17M17 14H23", pins: [[40, 10, "right"]], label: "above" }),
    lgOutput: EL(40, 20, { body: "M18 10A10 10 0 1 1 38 10A10 10 0 1 1 18 10Z", lines: "M0 10H18M21.5 3.5L34.5 16.5M34.5 3.5L21.5 16.5", pins: [[0, 10, "left"]], label: "above" }),
    lgClock: EL(40, 20, { body: "M0 0H28V20H0Z", lines: "M28 10H40M3 14H8V6H14V14H20V6H25", pins: [[40, 10, "right"]], label: "above" }),
    // ----- schematic: net labels, power symbols, no-connect flag, bus entry (the schematic editor gives them their meaning) -----
    scNetLabel: EL(20, 20, { lines: "M0 10H6V1", solid: "M6 1H18L15 5L18 9H6Z", pins: [[0, 10, "left"]] }),
    scGlobalLabel: EL(40, 20, { body: "M0 10L9 2H40V18H9Z", lines: "M15 10H34M29 6L34 10L29 14", pins: [[0, 10, "left"]] }),
    scPowerArrow: EL(40, 30, { lines: "M20 30V9", solid: "M20 0L27 11H13Z", pins: [[20, 30, "bottom"]], label: "above" }),
    scGndSignal: EL(40, 30, { body: "M6 12H34L20 28Z", lines: "M20 0V12", pins: [[20, 0, "top"]], label: "below" }),
    scGndChassis: EL(40, 30, { lines: "M20 0V12M6 12H34M10 12L4 24M20 12L14 24M30 12L24 24", pins: [[20, 0, "top"]], label: "below" }),
    scNoConnect: EL(20, 20, { lines: "M4 4L16 16M16 4L4 16", pins: [[10, 10, "top"]], label: "above" }),
    scBusEntry: EL(20, 20, { lines: "M0 20L20 0", pins: [[0, 20, "left"], [20, 0, "top"]], label: "above" })
};
/* The shapes as the page offers them, by notation. A type can be in several sets. */
const SHAPE_SETS = {
    basic: ["rect", "rounded", "ellipse", "circle", "diamond", "triangle", "parallelogram", "trapezoid", "hexagon", "pentagon", "star", "arrowRight", "arrowBoth", "callout", "cloud", "cylinder", "document", "note", "frame", "text"],
    flowchart: ["terminator", "rect", "diamond", "parallelogram", "predefined", "document", "manualInput", "manualOp", "hexagon", "delay", "display", "storedData", "cylinder", "dataStore", "circle", "offPage", "orNode", "frame"],
    uml: ["umlClass", "umlActor", "ellipse", "umlPackage", "umlComponent", "umlState", "umlInitial", "umlFinal", "diamond", "umlFork", "umlLifeline", "note"],
    er: ["rect", "erWeakEntity", "ellipse", "erKey", "erMulti", "diamond", "erWeakRel"],
    bpmn: ["bpmnStart", "bpmnInter", "bpmnEnd", "bpmnTask", "bpmnSub", "bpmnGateX", "bpmnGatePlus", "bpmnGateO", "bpmnData", "bpmnStore", "bpmnNote", "pool", "frame"],
    network: ["netPc", "netLaptop", "netPhone", "netServer", "netDb", "netRouter", "netSwitch", "netFirewall", "netCloud", "netGlobe", "netPrinter", "netUser"],
    electrical: ["elResistor", "elResistorUS", "elPot", "elCapacitor", "elCapPolar", "elInductor", "elDiode", "elLed", "elZener", "elBattery", "elDcSource", "elAcSource",
        "elCurrentSource", "elGround", "elVcc", "elSwitch", "elPushButton", "elLamp", "elFuse", "elNpn", "elPnp", "elMosfet", "elOpAmp", "elTransformer", "elMotor",
        "elVoltmeter", "elAmmeter", "elSpeaker", "elAntenna", "elRelay", "elRelayCoil", "elContactNO", "elContactNC", "elSwitchSpdt", "elCrystal", "elThyristor", "elTriac",
        "elPhotodiode", "elPhototransistor", "elOptocoupler", "elLdr", "elThermistor", "elCapVar", "elInductorCore", "elBuzzer", "elMicrophone", "elRegulator",
        "elIc8", "elIc14", "elIc16", "elJunction", "elTerminal", "text"],
    logic: ["lgAnd", "lgNand", "lgOr", "lgNor", "lgXor", "lgXnor", "lgNot", "lgBuffer", "lgAndIec", "lgNandIec", "lgOrIec", "lgNorIec", "lgXorIec", "lgNotIec",
        "lgDff", "lgSrLatch", "elJunction", "elTerminal", "text"]
};
const LINE_KINDS = ["straight", "elbow", "curved"];
const ARROWS = ["none", "arrow", "triangle", "hollowTriangle", "diamond", "hollowDiamond", "circle", "one", "onlyOne", "many", "oneMany", "zeroOne", "zeroMany"];
const DASHES = { solid: null, dashed: [8, 5], dotted: [2, 4] };
const SIDES = ["auto", "top", "right", "bottom", "left"];
const SIDE_LIST = ["top", "right", "bottom", "left"];
const ALIGNS = ["left", "center", "right"];
const NORMAL = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
const MIN_SIZE = 10;
const IMAGE_LIMIT = 3 * 1024 * 1024;                                                   // the longest data: URL kept for a picture

/* Diagrams read best in a sans-serif face: DejaVu Sans (font-forge's embedded family, Latin + Cyrillic + Greek) when
   the page has it, else font-forge's own default family. */
const DEFAULT_FAMILY = textFontData.defaults.family;
const NODE_DEFAULTS = Object.freeze({ text: "", fill: "auto", opacity: 1, stroke: "auto", strokeWidth: 2, dash: "solid", textColor: "auto",
    fontSize: 14, family: DEFAULT_FAMILY, bold: false, italic: false, align: "center", rot: 0 });
const DOTS = ["auto", "on", "off"];
const EDGE_DEFAULTS = Object.freeze({ fromSide: "auto", toSide: "auto", fromPin: -1, toPin: -1, dots: "auto", kind: "elbow", startArrow: "none", endArrow: "triangle", stroke: "auto",
    strokeWidth: 2, dash: "solid", text: "", textColor: "auto", fontSize: 12, family: DEFAULT_FAMILY, bold: false, italic: false });
const PAGE_DEFAULTS = Object.freeze({ background: "#ffffff", transparent: true, grid: true, snap: true, gridSize: 10, padding: 24, junctions: true });

/* ===== the diagram ===== */
const PAGE_IMAGE_FITS = ["cover", "contain", "stretch", "tile"];
const num = (v, d, min, max) => { v = parseFloat(v); if (!isFinite(v)) v = d; if (min != null) v = Math.max(min, v); if (max != null) v = Math.min(max, v); return v; };
const pick = (v, list, d) => (list.indexOf(v) >= 0 ? v : d);
const color = (v, d) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : (v === "none" || v === "auto" ? v : d));
const str = (v, max) => (v == null ? "" : String(v).slice(0, max));
const IMAGE_SRC = /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/;
function textProps(src, def) {
    return { text: str(src.text, 2000), textColor: color(src.textColor, def.textColor), fontSize: num(src.fontSize, def.fontSize, 6, 96),
        family: str(src.family, 100) || def.family, bold: !!src.bold, italic: !!src.italic };
}
function normalizeNode(n) {
    n = n || {}; const D = NODE_DEFAULTS;
    let type = SHAPES[n.type] ? n.type : "rect";
    const src = typeof n.src === "string" && IMAGE_SRC.test(n.src) && n.src.length <= IMAGE_LIMIT ? n.src : "";
    if (type === "image" && !src) type = "rect";
    const sh = SHAPES[type];
    const out = Object.assign({ id: str(n.id, 40), type: type, x: r2(num(n.x, 0)), y: r2(num(n.y, 0)), w: r2(num(n.w, sh.size[0], MIN_SIZE, 6000)),
        h: r2(num(n.h, sh.size[1], MIN_SIZE, 6000)), rot: sh.fixed ? 0 : pick(+n.rot, [0, 90, 180, 270], 0), group: str(n.group, 40),
        ref: str(n.ref, 20), value: str(n.value, 60),
        fill: color(n.fill, D.fill), opacity: num(n.opacity, D.opacity, 0.05, 1), stroke: color(n.stroke, D.stroke),
        strokeWidth: num(n.strokeWidth, D.strokeWidth, 0, 20), dash: pick(n.dash, Object.keys(DASHES), D.dash), align: pick(n.align, ALIGNS, sh.align || D.align) }, textProps(n, D));
    if (type === "image") out.src = src;
    if (typeof n.closed === "boolean") out.closed = n.closed;                            // a switch's position (schematic editor)
    if (n.fields && typeof n.fields === "object" && !Array.isArray(n.fields)) {           // a component's fields (footprint, datasheet, own ones): name -> text
        const f = {}; Object.keys(n.fields).slice(0, 20).forEach((k) => { const key = str(k, 30).trim(), v = str(n.fields[k], 300); if (key && v) f[key] = v; });
        if (Object.keys(f).length) out.fields = f;
    }
    return out;
}
function normalizeEnd(e) {
    if (e && typeof e === "object") return { x: r2(num(e.x, 0)), y: r2(num(e.y, 0)) };
    return str(e, 40);
}
function normalizeEdge(e) {
    e = e || {}; const D = EDGE_DEFAULTS;
    const out = Object.assign({ id: str(e.id, 40), from: normalizeEnd(e.from), to: normalizeEnd(e.to), fromSide: pick(e.fromSide, SIDES, D.fromSide), toSide: pick(e.toSide, SIDES, D.toSide),
        fromPin: Math.round(num(e.fromPin, -1, -1, 999)), toPin: Math.round(num(e.toPin, -1, -1, 999)), dots: pick(e.dots, DOTS, D.dots),
        points: (Array.isArray(e.points) ? e.points : []).slice(0, 60).filter((q) => q && typeof q === "object").map((q) => ({ x: r2(num(q.x, 0)), y: r2(num(q.y, 0)) })),
        kind: pick(e.kind, LINE_KINDS, D.kind), startArrow: pick(e.startArrow, ARROWS, D.startArrow), endArrow: pick(e.endArrow, ARROWS, D.endArrow),
        stroke: color(e.stroke, D.stroke), strokeWidth: num(e.strokeWidth, D.strokeWidth, 0.5, 20), dash: pick(e.dash, Object.keys(DASHES), D.dash) }, textProps(e, D));
    if (e.bus) out.bus = true;                                                         // a bus: a bundle of named signals (schematic editor)
    return out;
}
/* Any object -> a valid diagram: unknown values replaced by defaults, ids made unique, edges to missing nodes dropped. */
function normalize(d) {
    d = d || {}; const p = d.page || {}, PD = PAGE_DEFAULTS, seen = {};
    const out = { version: 1, page: { background: /^#[0-9a-f]{6}$/i.test(p.background) ? p.background.toLowerCase() : PD.background, transparent: p.transparent == null ? PD.transparent : !!p.transparent, grid: p.grid == null ? PD.grid : !!p.grid,
        snap: p.snap == null ? PD.snap : !!p.snap, gridSize: num(p.gridSize, PD.gridSize, 2, 100), padding: num(p.padding, PD.padding, 0, 400),
        junctions: p.junctions == null ? PD.junctions : !!p.junctions, refStyle: p.refStyle === "gost" ? "gost" : "iec" }, nodes: [], edges: [] };
    const im = p.image;
    if (im && typeof im.src === "string" && im.src) out.page.image = { src: im.src, fit: PAGE_IMAGE_FITS.indexOf(im.fit) >= 0 ? im.fit : "cover",
        opacity: num(im.opacity, 1, 0, 1), w: num(im.w, 0, 0, 100000), h: num(im.h, 0, 0, 100000) };
    const uid = (item, prefix) => { if (!item.id || seen[item.id]) item.id = newId(out, prefix, seen); seen[item.id] = true; return item; };
    (Array.isArray(d.nodes) ? d.nodes : []).slice(0, 2000).forEach((n) => out.nodes.push(uid(normalizeNode(n), "n")));
    const has = {}; out.nodes.forEach((n) => { has[n.id] = true; });
    (Array.isArray(d.edges) ? d.edges : []).slice(0, 4000).forEach((e) => {
        const x = normalizeEdge(e);
        if ((typeof x.from === "string" && !has[x.from]) || (typeof x.to === "string" && !has[x.to])) return;
        out.edges.push(uid(x, "e"));
    });
    return out;
}
function newId(d, prefix, seen) {
    const used = seen || {}; if (!seen) d.nodes.concat(d.edges).forEach((i) => { used[i.id] = true; });
    let i = 1; while (used[prefix + i]) i++;
    return prefix + i;
}
function createDiagram() { return normalize({}); }
function clone(d) { return JSON.parse(JSON.stringify(d)); }
function findNode(d, id) { return typeof id === "string" ? d.nodes.find((n) => n.id === id) || null : null; }
function findEdge(d, id) { return d.edges.find((e) => e.id === id) || null; }
function find(d, id) { return findNode(d, id) || findEdge(d, id); }
function snap(d, v) { return d.page.snap ? Math.round(v / d.page.gridSize) * d.page.gridSize : r2(v); }

/* A new node; containers go under everything else, the rest on top. */
function addNode(d, type, x, y, props) {
    const n = normalizeNode(Object.assign({}, props, { type: type, x: x, y: y }));
    n.id = newId(d, "n");
    if (SHAPES[n.type].container) { let i = 0; while (i < d.nodes.length && SHAPES[d.nodes[i].type].container) i++; d.nodes.splice(i, 0, n); }   // after the other containers
    else d.nodes.push(n);
    return n;
}
function addEdge(d, from, to, props) {
    const e = normalizeEdge(Object.assign({}, props, { from: from, to: to }));
    e.id = newId(d, "e"); d.edges.push(e); return e;
}
/* Removes nodes and edges by id; an edge attached to a removed node goes too. Returns the removed ids. */
function remove(d, ids) {
    const gone = {}; ids.forEach((id) => { gone[id] = true; });
    d.edges.forEach((e) => { if ((typeof e.from === "string" && gone[e.from]) || (typeof e.to === "string" && gone[e.to])) gone[e.id] = true; });
    d.nodes = d.nodes.filter((n) => !gone[n.id]); d.edges = d.edges.filter((e) => !gone[e.id]);
    return Object.keys(gone);
}
/* Takes a part of a diagram (copy) and puts it into this or another one (paste, duplicate): the nodes, and the edges
   whose both ends are among them or free. Groups are kept, under new names. Returns the new ids. */
function extract(d, ids) {
    const nodes = d.nodes.filter((n) => ids.indexOf(n.id) >= 0), has = {}; nodes.forEach((n) => { has[n.id] = true; });
    const ok = (v) => typeof v !== "string" || has[v];
    return clone({ nodes: nodes, edges: d.edges.filter((e) => ok(e.from) && ok(e.to) && (ids.indexOf(e.id) >= 0 || (has[e.from] && has[e.to]))) });
}
function insert(d, part, dx, dy) {
    const map = {}, groups = {}, out = [];
    (part.nodes || []).forEach((n) => {
        const c = addNode(d, n.type, n.x + dx, n.y + dy, n); map[n.id] = c.id; out.push(c.id);
        if (n.group) c.group = groups[n.group] || (groups[n.group] = newGroup(d));
    });
    const end = (v) => (typeof v === "string" ? map[v] : { x: v.x + dx, y: v.y + dy });
    (part.edges || []).forEach((e) => {
        const a = end(e.from), b = end(e.to); if (!a || !b) return;
        out.push(addEdge(d, a, b, Object.assign({}, e, { points: (e.points || []).map((q) => ({ x: q.x + dx, y: q.y + dy })) })).id);
    });
    return out;
}
function duplicate(d, ids, dx, dy) { return insert(d, extract(d, ids), dx, dy); }

/* ----- groups and containers ----- */
function newGroup(d) { const used = {}; d.nodes.forEach((n) => { if (n.group) used[n.group] = true; }); let i = 1; while (used["g" + i]) i++; return "g" + i; }
/* Makes one group of the given nodes (at least two); returns its name. ungroup() dissolves the groups of the given nodes. */
function group(d, ids) {
    const nodes = d.nodes.filter((n) => ids.indexOf(n.id) >= 0); if (nodes.length < 2) return "";
    const g = newGroup(d); nodes.forEach((n) => { n.group = g; }); return g;
}
function ungroup(d, ids) {
    const gs = {}; d.nodes.forEach((n) => { if (ids.indexOf(n.id) >= 0 && n.group) gs[n.group] = true; });
    let c = 0; d.nodes.forEach((n) => { if (gs[n.group]) { n.group = ""; c++; } });
    return c;
}
/* The ids plus everybody who goes with them: the other members of their groups. */
function withGroups(d, ids) {
    const gs = {}, out = ids.slice();
    d.nodes.forEach((n) => { if (n.group && ids.indexOf(n.id) >= 0) gs[n.group] = true; });
    d.nodes.forEach((n) => { if (gs[n.group] && out.indexOf(n.id) < 0) out.push(n.id); });
    return out;
}
/* The nodes lying in a container: their centre is inside it and they are not bigger than it. */
function contents(d, c) {
    return d.nodes.filter((n) => n !== c && n.w * n.h < c.w * c.h && n.x + n.w / 2 >= c.x && n.x + n.w / 2 <= c.x + c.w && n.y + n.h / 2 >= c.y && n.y + n.h / 2 <= c.y + c.h);
}
/* The ids plus the contents of every container among them (containers inside containers too). */
function withContents(d, ids) {
    const out = ids.slice();
    for (let i = 0; i < out.length; i++) {
        const n = findNode(d, out[i]);
        if (n && SHAPES[n.type].container) contents(d, n).forEach((k) => { if (out.indexOf(k.id) < 0) out.push(k.id); });
    }
    return out;
}

/* ===== geometry ===== */
function nodeBox(n) { return { x: n.x, y: n.y, w: n.w, h: n.h }; }
function unionBox(a, b) {
    if (!a) return b; if (!b) return a;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x: x, y: y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
/* The size of the shape before it is turned, and how its drawing gets into the node's box:
   translate(tx, ty) rotate(angle) translate(ox, oy). */
function localSize(n) { return n.rot % 180 ? [n.h, n.w] : [n.w, n.h]; }
function placement(n) { const l = localSize(n); return n.rot ? [r2(n.x + n.w / 2), r2(n.y + n.h / 2), n.rot, r2(-l[0] / 2), r2(-l[1] / 2)] : [n.x, n.y, 0, 0, 0]; }
function turn(n, p) {                                                                   // a point of the unturned shape -> the diagram
    const l = localSize(n), a = n.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = p[0] - l[0] / 2, y = p[1] - l[1] / 2;
    return { x: r2(n.x + n.w / 2 + x * c - y * s), y: r2(n.y + n.h / 2 + x * s + y * c) };
}
/* The point of a node's outline in the middle of a side (as the node is seen). */
function anchor(n, side) {
    const sh = SHAPES[n.type], l = localSize(n), w = l[0], h = l[1];
    const ls = SIDE_LIST[(SIDE_LIST.indexOf(side) - n.rot / 90 + 4) % 4];                 // the side of the unturned shape that looks this way
    const own = sh.anchors ? sh.anchors(w, h)[ls] : null;
    return turn(n, own || (ls === "top" ? [w / 2, 0] : ls === "bottom" ? [w / 2, h] : ls === "left" ? [0, h / 2] : [w, h / 2]));
}
/* Turns nodes by a quarter (dir 1: clockwise, -1: back) around their own centres. */
function rotate(d, ids, dir) {
    let c = 0;
    d.nodes.forEach((n) => {
        if (ids.indexOf(n.id) < 0 || SHAPES[n.type].fixed) return;
        const cx = n.x + n.w / 2, cy = n.y + n.h / 2, w = n.w;
        n.rot = (n.rot + (dir < 0 ? 270 : 90)) % 360; n.w = n.h; n.h = w; n.x = r2(cx - n.w / 2); n.y = r2(cy - n.h / 2); c++;
    });
    return c;
}
function endCenter(d, v) { const n = findNode(d, v); return n ? { x: n.x + n.w / 2, y: n.y + n.h / 2 } : (v && typeof v === "object" ? v : null); }
function facing(a, b) { const dx = b.x - a.x, dy = b.y - a.y; return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : (dy >= 0 ? "bottom" : "top"); }
/* The pins of a node (electrical and logic symbols), as seen: [{ x, y, side }]; [] for other shapes. */
function pins(n) {
    const sh = SHAPES[n.type]; if (!sh.pins) return [];
    const l = localSize(n);
    return sh.pins(l[0], l[1]).map((p) => Object.assign(turn(n, p), { side: SIDE_LIST[(SIDE_LIST.indexOf(p[2]) + n.rot / 90) % 4] }));
}
/* The pin of a node closest to a point (ties: the one facing `toward`, e.g. the other end of the wire); -1 without pins. */
function nearestPin(n, x, y, toward) {
    const ps = pins(n); if (!ps.length) return -1;
    const dist = ps.map((p) => Math.hypot(p.x - x, p.y - y)), min = Math.min.apply(null, dist);
    const close = ps.map((p, i) => i).filter((i) => dist[i] <= min + 1);
    if (close.length > 1 && toward) { const f = facing({ x: ps[close[0]].x, y: ps[close[0]].y }, toward); const hit = close.find((i) => ps[i].side === f); if (hit != null) return hit; }
    return close[0];
}
function endPoint(d, v, side, other, pin) {
    const n = findNode(d, v), c = endCenter(d, v);
    if (n && SHAPES[n.type].pins) {
        const ps = pins(n);
        let i = pin >= 0 && pin < ps.length ? pin : -1;
        if (i < 0) {                                                                    // automatic: a pin on the asked side, or the one facing the other end
            const want = side !== "auto" ? side : facing(c, other);
            const cand = ps.map((p, k) => k).filter((k) => ps[k].side === want);
            const pool = cand.length ? cand : ps.map((p, k) => k);
            i = pool.reduce((best, k) => (Math.hypot(ps[k].x - other.x, ps[k].y - other.y) < Math.hypot(ps[best].x - other.x, ps[best].y - other.y) ? k : best), pool[0]);
        }
        return { p: { x: ps[i].x, y: ps[i].y }, side: ps[i].side, free: false, pin: i };
    }
    const s = side !== "auto" ? side : facing(c, other);
    return { p: n ? anchor(n, s) : { x: c.x, y: c.y }, side: s, free: !n };
}
/* Where an edge really ends: [start, end], each { p, side, free, pin } (pin: the pin index on a symbol; route() draws
   the line between these two points). null when an end is missing. */
function edgeEnds(d, e) {
    const ca = endCenter(d, e.from), cb = endCenter(d, e.to);
    if (!ca || !cb) return null;
    const vias = e.points || [], hasV = vias.length > 0;
    return [endPoint(d, e.from, e.fromSide, hasV ? vias[0] : cb, e.fromPin), endPoint(d, e.to, e.toSide, hasV ? vias[vias.length - 1] : ca, e.toPin)];
}
function simplify(pts) {
    const out = [];
    pts.forEach((p) => {
        const a = out[out.length - 1];
        if (a && Math.abs(a.x - p.x) < 0.01 && Math.abs(a.y - p.y) < 0.01) return;
        const b = out[out.length - 2];
        if (a && b && ((Math.abs(a.x - b.x) < 0.01 && Math.abs(a.x - p.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(a.y - p.y) < 0.01))) out.pop();
        out.push({ x: r2(p.x), y: r2(p.y) });
    });
    return out;
}
function elbow(a, sa, b, sb) {
    const g = 18, na = NORMAL[sa], nb = NORMAL[sb];
    const s1 = { x: a.x + na[0] * g, y: a.y + na[1] * g }, s2 = { x: b.x + nb[0] * g, y: b.y + nb[1] * g };
    const ha = na[0] !== 0, hb = nb[0] !== 0; let mid;
    if (ha && hb) {
        if (na[0] !== nb[0] && (s2.x - s1.x) * na[0] >= 0) { const mx = (s1.x + s2.x) / 2; mid = [{ x: mx, y: a.y }, { x: mx, y: b.y }]; return simplify([a].concat(mid, [b])); }
        if (na[0] === nb[0]) { const X = na[0] > 0 ? Math.max(s1.x, s2.x) : Math.min(s1.x, s2.x); mid = [{ x: X, y: s1.y }, { x: X, y: s2.y }]; }
        else { const my = (s1.y + s2.y) / 2; mid = [{ x: s1.x, y: my }, { x: s2.x, y: my }]; }
    } else if (!ha && !hb) {
        if (na[1] !== nb[1] && (s2.y - s1.y) * na[1] >= 0) { const my = (s1.y + s2.y) / 2; mid = [{ x: a.x, y: my }, { x: b.x, y: my }]; return simplify([a].concat(mid, [b])); }
        if (na[1] === nb[1]) { const Y = na[1] > 0 ? Math.max(s1.y, s2.y) : Math.min(s1.y, s2.y); mid = [{ x: s1.x, y: Y }, { x: s2.x, y: Y }]; }
        else { const mx = (s1.x + s2.x) / 2; mid = [{ x: mx, y: s1.y }, { x: mx, y: s2.y }]; }
    } else mid = ha ? [{ x: s2.x, y: s1.y }] : [{ x: s1.x, y: s2.y }];
    return simplify([a, s1].concat(mid, [s2, b]));
}
function bezierPoint(p, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    return { x: a * p[0].x + b * p[1].x + c * p[2].x + e * p[3].x, y: a * p[0].y + b * p[1].y + c * p[2].y + e * p[3].y };
}
/* Where an edge runs now: { points (a polyline that follows it), d (path data), start / end (points), startAngle / endAngle
   (direction of the line at each end, pointing into the end), label (the middle of the line) }. null if an end is missing. */
/* An orthogonal polyline from a (leaving along sideA) through the via points to b (entering along sideB). */
function orthoThrough(a, sa, vias, b, sb) {
    const out = [{ x: a.x, y: a.y }]; let horiz = NORMAL[sa][0] !== 0;
    const go = (q) => {
        const c = out[out.length - 1];
        if (Math.abs(c.x - q.x) < 0.01 || Math.abs(c.y - q.y) < 0.01) { if (Math.abs(c.x - q.x) >= 0.01) horiz = false; else if (Math.abs(c.y - q.y) >= 0.01) horiz = true; out.push({ x: q.x, y: q.y }); return; }
        out.push(horiz ? { x: q.x, y: c.y } : { x: c.x, y: q.y }); out.push({ x: q.x, y: q.y });
    };
    vias.forEach(go);
    const c = out[out.length - 1], inH = NORMAL[sb][0] !== 0;                            // the last segment enters b along its side
    if (!(Math.abs(c.x - b.x) < 0.01 || Math.abs(c.y - b.y) < 0.01)) out.push(inH ? { x: c.x, y: b.y } : { x: b.x, y: c.y });
    else if (inH && Math.abs(c.y - b.y) >= 0.01 && out.length > 1) { const nb = NORMAL[sb]; out.push({ x: b.x + nb[0] * 18, y: c.y }, { x: b.x + nb[0] * 18, y: b.y }); }
    else if (!inH && Math.abs(c.x - b.x) >= 0.01 && out.length > 1) { const nb = NORMAL[sb]; out.push({ x: c.x, y: b.y + nb[1] * 18 }, { x: b.x, y: b.y + nb[1] * 18 }); }
    out.push({ x: b.x, y: b.y });
    return simplify(out);
}
/* A smooth path through points (Catmull-Rom as cubic Béziers) and a polyline that follows it. */
function smoothThrough(P) {
    let d = `M${r2(P[0].x)} ${r2(P[0].y)}`; const pts = [P[0]];
    for (let i = 0; i < P.length - 1; i++) {
        const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
        const c = [p1, { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, p2];
        d += `C${r2(c[1].x)} ${r2(c[1].y)} ${r2(c[2].x)} ${r2(c[2].y)} ${r2(p2.x)} ${r2(p2.y)}`;
        for (let k = 1; k <= 12; k++) pts.push(bezierPoint(c, k / 12));
    }
    return { d: d, pts: pts };
}
function route(d, e) {
    const ca = endCenter(d, e.from), cb = endCenter(d, e.to);
    if (!ca || !cb) return null;
    const vias = e.points || [], hasV = vias.length > 0;
    const A = endPoint(d, e.from, e.fromSide, hasV ? vias[0] : cb, e.fromPin), B = endPoint(d, e.to, e.toSide, hasV ? vias[vias.length - 1] : ca, e.toPin), a = A.p, b = B.p;
    let pts, path;
    if (hasV) {                                                                         // bends set by hand: the line passes through them
        if (e.kind === "elbow") pts = orthoThrough(a, A.side, vias, b, B.side);
        else if (e.kind === "straight") pts = simplify([a].concat(vias, [b]));
        if (pts) path = "M" + pts.map((p) => `${p.x} ${p.y}`).join("L");
        else { const sm = smoothThrough([a].concat(vias, [b])); pts = sm.pts; path = sm.d; }
    } else if (e.kind === "curved") {
        const k = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y) * 0.4), na = NORMAL[A.side], nb = NORMAL[B.side];
        const c = [a, { x: a.x + na[0] * k, y: a.y + na[1] * k }, { x: b.x + nb[0] * k, y: b.y + nb[1] * k }, b];
        pts = []; for (let i = 0; i <= 24; i++) pts.push(bezierPoint(c, i / 24));
        path = `M${r2(a.x)} ${r2(a.y)}C${r2(c[1].x)} ${r2(c[1].y)} ${r2(c[2].x)} ${r2(c[2].y)} ${r2(b.x)} ${r2(b.y)}`;
    } else {
        pts = e.kind === "elbow" ? elbow(a, A.side, b, B.side) : [{ x: r2(a.x), y: r2(a.y) }, { x: r2(b.x), y: r2(b.y) }];
        path = "M" + pts.map((p) => `${p.x} ${p.y}`).join("L");
    }
    const n = pts.length, ang = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
    let total = 0; const seg = [];
    for (let i = 1; i < n; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); seg.push(l); total += l; }
    let half = total / 2, label = pts[0];
    for (let i = 0; i < seg.length; i++) {
        if (half <= seg[i] || i === seg.length - 1) { const t = seg[i] ? Math.min(1, half / seg[i]) : 0; label = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t }; break; }
        half -= seg[i];
    }
    return { points: pts, d: path, start: pts[0], end: pts[n - 1], startAngle: ang(pts[1], pts[0]), endAngle: ang(pts[n - 2], pts[n - 1]), label: label, length: total };
}
/* ----- bends set by hand -----
   Dragging segment k of the line as it is drawn (route().points) by (dx, dy): a right-angle line moves the segment
   across itself (an end segment gets a jog, so its pin stays); a straight or curved line gets a new bend there.
   The edge keeps the inner corners as its via points from then on. */
function moveSegment(d, e, k, dx, dy) {
    const r = route(d, e); if (!r) return;
    const P = r.points.map((q) => ({ x: q.x, y: q.y })), last = P.length - 2;
    if (k < 0 || k > last) return;
    if (e.kind !== "elbow") {
        const mid = { x: r2((P[k].x + P[k + 1].x) / 2 + dx), y: r2((P[k].y + P[k + 1].y) / 2 + dy) };
        const vi = viaIndexForSegment(e, r, k); e.points.splice(vi, 0, mid); return;
    }
    const horiz = Math.abs(P[k].y - P[k + 1].y) < 0.01, off = horiz ? { x: 0, y: dy } : { x: dx, y: 0 };
    const shift = (q) => ({ x: r2(q.x + off.x), y: r2(q.y + off.y) });
    let Q = P.slice();
    if (k === 0 && k === last) {                                                         // one straight segment between the ends: a U turn through two new corners
        const m1 = { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2 };
        Q = [P[0], horiz ? { x: P[0].x + (P[1].x - P[0].x) / 4, y: m1.y } : { x: m1.x, y: P[0].y + (P[1].y - P[0].y) / 4 }, null, null, horiz ? { x: P[1].x - (P[1].x - P[0].x) / 4, y: m1.y } : { x: m1.x, y: P[1].y - (P[1].y - P[0].y) / 4 }, P[1]];
        Q[2] = shift(Q[1]); Q[3] = shift(Q[4]);
    } else {
        if (k === 0) { const m = horiz ? { x: (P[0].x + P[1].x) / 2, y: P[0].y } : { x: P[0].x, y: (P[0].y + P[1].y) / 2 }; Q.splice(1, 0, m); k = 1; }
        if (k === Q.length - 2) { const a = Q[k], b = Q[k + 1], m = horiz ? { x: (a.x + b.x) / 2, y: b.y } : { x: b.x, y: (a.y + b.y) / 2 }; Q.splice(k + 1, 0, m); }
        Q[k] = shift(Q[k]); Q[k + 1] = shift(Q[k + 1]);
    }
    e.points = simplify(Q).slice(1, -1).map((q) => ({ x: r2(q.x), y: r2(q.y) }));
}
/* where a new via point on segment k of the drawn line goes in e.points: after the vias that come before that segment
   along the line (every via lies on the drawn line) */
function viaIndexForSegment(e, r, k) {
    if (!e.points.length) return 0;
    const P = r.points, cum = [0];
    for (let j = 1; j < P.length; j++) cum.push(cum[j - 1] + Math.hypot(P[j].x - P[j - 1].x, P[j].y - P[j - 1].y));
    const along = (q) => { let m = Infinity, pos = 0; for (let j = 1; j < P.length; j++) { const dd = distToSegment(q, P[j - 1], P[j]); if (dd < m - 1e-6) { m = dd; pos = cum[j - 1] + Math.hypot(q.x - P[j - 1].x, q.y - P[j - 1].y); } } return pos; };
    const t = (cum[k] + cum[k + 1]) / 2;
    return e.points.filter((v) => along(v) < t).length;
}
/* Adds a bend where the line passes near (x, y); returns its index in e.points, or -1. A right-angle line without
   bends first takes its automatic corners as bends, so it keeps its shape. */
function addBend(d, e, x, y) {
    if (!e.points.length && e.kind === "elbow") { const r0 = route(d, e); if (!r0) return -1; e.points = r0.points.slice(1, -1).map((p) => ({ x: p.x, y: p.y })); }
    const r = route(d, e); if (!r) return -1;
    let k = 0, m = Infinity;
    for (let j = 1; j < r.points.length; j++) { const dd = distToSegment({ x: x, y: y }, r.points[j - 1], r.points[j]); if (dd < m) { m = dd; k = j - 1; } }
    const a = r.points[k], b = r.points[k + 1], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
    const q = { x: r2(a.x + t * dx), y: r2(a.y + t * dy) };                               // on the line itself: nothing moves until it is dragged
    const P = r.points, cum = [0];
    for (let j = 1; j < P.length; j++) cum.push(cum[j - 1] + Math.hypot(P[j].x - P[j - 1].x, P[j].y - P[j - 1].y));
    const along = (v) => { let mm = Infinity, pos = 0; for (let j = 1; j < P.length; j++) { const dd = distToSegment(v, P[j - 1], P[j]); if (dd < mm - 1e-6) { mm = dd; pos = cum[j - 1] + Math.hypot(v.x - P[j - 1].x, v.y - P[j - 1].y); } } return pos; };
    const tq = cum[k] + Math.hypot(q.x - a.x, q.y - a.y), i = e.points.filter((v) => along(v) < tq).length;
    e.points.splice(i, 0, q); return i;
}
function removeBend(e, i) { if (i >= 0 && i < e.points.length) e.points.splice(i, 1); }
function resetBends(e) { e.points = []; }

/* ----- junction dots -----
   A wire is an edge without arrows. A dot is drawn where a wire's end meets the inside of another wire (a T), and
   where three or more conductors meet in one point (wire ends, plus the lead of a symbol when they end on its pin).
   page.junctions switches the automatic dots; a wire's dots: "auto" (the rule), "on" (both its ends always), "off".
   With setCornerJoins(true) (the schematic editor: as in KiCad, where every straight piece is a wire of its own) a
   wire's bends are joints too: a bend that meets another wire's end or bend, or a pin, gets a dot; a T gets one only
   for a free wire end (an end on a pin that lies on another wire is not joined there, as in KiCad). */
let cornerJoins = false;
function setCornerJoins(on) { cornerJoins = !!on; }
const bendsOf = (e, r) => (e.kind === "curved" && !(e.points && e.points.length) ? [] : r.points.slice(1, -1));
function junctions(d) {
    const wires = [];
    d.edges.forEach((e) => { if (e.startArrow === "none" && e.endArrow === "none") { const r = route(d, e); if (r) wires.push({ e: e, r: r }); } });
    const out = [], near = (p, q) => Math.abs(p.x - q.x) < 0.6 && Math.abs(p.y - q.y) < 0.6;
    const add = (p, w) => { if (!out.some((o) => near(o, p))) out.push({ x: p.x, y: p.y, r: r2(2.5 + w.e.strokeWidth), fill: w.e.stroke, id: w.e.id }); };
    wires.forEach((w) => {
        if (w.e.dots === "off") return;
        [["from", w.r.start], ["to", w.r.end]].forEach((end) => {
            const p = end[1];
            if (w.e.dots === "on") { add(p, w); return; }
            if (!d.page.junctions) return;
            let count = typeof w.e[end[0]] === "string" ? 1 : 0;                       // the lead of the symbol (or the shape) it ends on
            wires.forEach((o) => { if (near(o.r.start, p)) count++; if (near(o.r.end, p)) count++; if (cornerJoins && o !== w) bendsOf(o.e, o.r).forEach((q) => { if (near(q, p)) count += 2; }); });
            const tee = !(cornerJoins && typeof w.e[end[0]] === "string") && wires.some((o) => o !== w && !near(o.r.start, p) && !near(o.r.end, p) && !(cornerJoins && bendsOf(o.e, o.r).some((q) => near(q, p))) &&
                o.r.points.some((q, j) => j > 0 && distToSegment(p, o.r.points[j - 1], q) < 0.6));
            if (count >= 3 || tee) add(p, w);
        });
    });
    if (cornerJoins && d.page.junctions) {                                           // bends that meet something
        const pinPts = []; d.nodes.forEach((n) => { if (SHAPES[n.type] && SHAPES[n.type].pins) pins(n).forEach((q) => pinPts.push(q)); });
        wires.forEach((w) => {
            if (w.e.dots === "off") return;
            bendsOf(w.e, w.r).forEach((p) => {
                let count = 2;
                wires.forEach((o) => { if (o === w) return; if (near(o.r.start, p)) count++; if (near(o.r.end, p)) count++; bendsOf(o.e, o.r).forEach((q) => { if (near(q, p)) count += 2; }); });
                pinPts.forEach((q) => { if (near(q, p)) count++; });
                if (count >= 3) add(p, w);
            });
        });
    }
    return out;
}
/* Joins a wire in the middle: splits it at the point closest to (x, y) into two wires that meet at a new Junction
   symbol (bends before the point stay with the first part, the rest with the second; style, text and dots are kept
   on both). Returns the junction node, or null. Whatever is then attached to the junction stays joined to both
   parts, however they move. */
function splitWire(d, edgeId, x, y) {
    const e = findEdge(d, edgeId); if (!e) return null;
    const r = route(d, e); if (!r) return null;
    const P = r.points, cum = [0];
    for (let j = 1; j < P.length; j++) cum.push(cum[j - 1] + Math.hypot(P[j].x - P[j - 1].x, P[j].y - P[j - 1].y));
    let k = 0, m = Infinity, q = P[0];
    for (let j = 1; j < P.length; j++) {
        const a = P[j - 1], b = P[j], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0, c = { x: a.x + t * dx, y: a.y + t * dy }, dd = Math.hypot(c.x - x, c.y - y);
        if (dd < m) { m = dd; k = j - 1; q = c; }
    }
    q = { x: r2(q.x), y: r2(q.y) };
    const along = (v) => { let mm = Infinity, pos = 0; for (let j = 1; j < P.length; j++) { const dd = distToSegment(v, P[j - 1], P[j]); if (dd < mm - 1e-6) { mm = dd; pos = cum[j - 1] + Math.hypot(v.x - P[j - 1].x, v.y - P[j - 1].y); } } return pos; };
    const tq = cum[k] + Math.hypot(q.x - P[k].x, q.y - P[k].y);
    const sz = SHAPES.elJunction.size, j = addNode(d, "elJunction", r2(q.x - sz[0] / 2), r2(q.y - sz[1] / 2), { stroke: e.stroke });
    const keep = {}; ["kind", "stroke", "strokeWidth", "dash", "dots", "bus", "textColor", "fontSize", "family", "bold", "italic"].forEach((k2) => { keep[k2] = e[k2]; });
    const second = addEdge(d, j.id, e.to, Object.assign({}, keep, { toSide: e.toSide, toPin: e.toPin, startArrow: "none", endArrow: e.endArrow, points: e.points.filter((v) => along(v) > tq + 0.01) }));
    e.points = e.points.filter((v) => along(v) < tq - 0.01);
    e.to = j.id; e.toSide = "auto"; e.toPin = -1; e.endArrow = "none";
    second.text = ""; second.fromPin = -1;
    return j;
}
/* The point of the nearest wire within tol of (x, y), or null: a free wire end dropped there lands on that wire. */
function wirePoint(d, x, y, tol, except) {
    let best = null, m = tol;
    d.edges.forEach((e) => {
        if (e.id === except || e.startArrow !== "none" || e.endArrow !== "none") return;
        const r = route(d, e); if (!r) return;
        for (let j = 1; j < r.points.length; j++) {
            const a = r.points[j - 1], b = r.points[j], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
            const t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0, q = { x: a.x + t * dx, y: a.y + t * dy }, dd = Math.hypot(q.x - x, q.y - y);
            if (dd < m) { m = dd; best = { x: r2(q.x), y: r2(q.y), edge: e.id }; }
        }
    });
    return best;
}
function distToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
/* The topmost node under a point. A container is hit only on its title band and its border: what lies inside stays reachable. */
function nodeAt(d, x, y, pad) {
    pad = pad || 0;
    for (let i = d.nodes.length - 1; i >= 0; i--) {
        const n = d.nodes[i];
        if (!(x >= n.x - pad && x <= n.x + n.w + pad && y >= n.y - pad && y <= n.y + n.h + pad)) continue;
        const c = SHAPES[n.type].container;
        if (!c) return n;
        const b = 6 + pad;
        if ((c === "top" ? y <= n.y + BAND : x <= n.x + BAND) || x <= n.x + b || x >= n.x + n.w - b || y <= n.y + b || y >= n.y + n.h - b) return n;
    }
    return null;
}
function edgeAt(d, x, y, tol) {
    tol = tol || 6;
    for (let i = d.edges.length - 1; i >= 0; i--) {
        const r = route(d, d.edges[i]); if (!r) continue;
        for (let j = 1; j < r.points.length; j++) if (distToSegment({ x: x, y: y }, r.points[j - 1], r.points[j]) <= tol + d.edges[i].strokeWidth / 2) return d.edges[i];
    }
    return null;
}
function itemsInRect(d, box) {
    const inside = (p) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
    const ids = d.nodes.filter((n) => n.x >= box.x && n.y >= box.y && n.x + n.w <= box.x + box.w && n.y + n.h <= box.y + box.h).map((n) => n.id);
    d.edges.forEach((e) => { const r = route(d, e); if (r && r.points.every(inside)) ids.push(e.id); });
    return ids;
}
/* The box around the given items (all of them without ids); null for an empty diagram. */
function bounds(d, ids) {
    let box = null;
    d.nodes.forEach((n) => { if (!ids || ids.indexOf(n.id) >= 0) box = unionBox(box, nodeBox(n)); });
    d.edges.forEach((e) => {
        if (ids && ids.indexOf(e.id) < 0) return;
        const r = route(d, e); if (!r) return;
        r.points.forEach((p) => { box = unionBox(box, { x: p.x - 6, y: p.y - 6, w: 12, h: 12 }); });
    });
    return box;
}
/* Moves nodes and edges; the bends of an edge move with it when the edge is among the ids or both its ends move. */
function move(d, ids, dx, dy) {
    d.nodes.forEach((n) => { if (ids.indexOf(n.id) >= 0) { n.x = r2(n.x + dx); n.y = r2(n.y + dy); } });
    d.edges.forEach((e) => {
        const self = ids.indexOf(e.id) >= 0, goes = (v) => (typeof v === "string" ? ids.indexOf(v) >= 0 : self);
        if (self) ["from", "to"].forEach((k) => { if (typeof e[k] === "object") e[k] = { x: r2(e[k].x + dx), y: r2(e[k].y + dy) }; });
        if (e.points.length && (self || (goes(e.from) && goes(e.to)))) e.points = e.points.map((q) => ({ x: r2(q.x + dx), y: r2(q.y + dy) }));
    });
}
/* how: left | center | right | top | middle | bottom (nodes only, to the box around them) */
function align(d, ids, how) {
    const nodes = d.nodes.filter((n) => ids.indexOf(n.id) >= 0); if (nodes.length < 2) return;
    const b = bounds({ nodes: nodes, edges: [] });
    nodes.forEach((n) => {
        if (how === "left") n.x = b.x; else if (how === "right") n.x = r2(b.x + b.w - n.w); else if (how === "center") n.x = r2(b.x + (b.w - n.w) / 2);
        else if (how === "top") n.y = b.y; else if (how === "bottom") n.y = r2(b.y + b.h - n.h); else if (how === "middle") n.y = r2(b.y + (b.h - n.h) / 2);
    });
}
/* axis: "h" | "v": equal gaps between the nodes, the outer two stay. */
function distribute(d, ids, axis) {
    const k = axis === "v" ? "y" : "x", s = axis === "v" ? "h" : "w";
    const nodes = d.nodes.filter((n) => ids.indexOf(n.id) >= 0).sort((a, b) => a[k] - b[k]); if (nodes.length < 3) return;
    const first = nodes[0], last = nodes[nodes.length - 1], used = nodes.reduce((t, n) => t + n[s], 0);
    const gap = (last[k] + last[s] - first[k] - used) / (nodes.length - 1); let pos = first[k];
    nodes.forEach((n) => { n[k] = r2(pos); pos += n[s] + gap; });
}
/* how: front | back | forward | backward (nodes) */
function order(d, ids, how) {
    const sel = d.nodes.filter((n) => ids.indexOf(n.id) >= 0), rest = d.nodes.filter((n) => ids.indexOf(n.id) < 0);
    if (!sel.length) return;
    if (how === "front") d.nodes = rest.concat(sel);
    else if (how === "back") d.nodes = sel.concat(rest);
    else {
        const list = d.nodes.slice(), step = how === "forward" ? 1 : -1;
        const idx = (how === "forward" ? sel.slice().reverse() : sel).map((n) => list.indexOf(n));
        idx.forEach((i) => { const j = i + step; if (j < 0 || j >= list.length || ids.indexOf(list[j].id) >= 0) return; const t = list[i]; list[i] = list[j]; list[j] = t; });
        d.nodes = list;
    }
}

/* ===== tree layout =====
   Arranges the nodes as trees along the edges (from -> to): direction "down" (levels are rows) or "right" (levels are
   columns). Roots are nodes nobody points to; a node reached twice keeps its first parent; nodes without edges are
   left where they are. Returns the number of nodes placed. */
function layoutTree(d, opts) {
    opts = opts || {};
    const down = opts.direction !== "right", gap = num(opts.gap, 30, 0, 400), levelGap = num(opts.levelGap, 60, 0, 600);
    const kids = {}, parent = {}, linked = {};
    d.edges.forEach((e) => {
        if (typeof e.from !== "string" || typeof e.to !== "string" || e.from === e.to) return;
        linked[e.from] = linked[e.to] = true;
        if (parent[e.to] != null) return;
        let p = e.from, loop = false; while (p != null) { if (p === e.to) { loop = true; break; } p = parent[p]; }
        if (loop) return;
        parent[e.to] = e.from; (kids[e.from] || (kids[e.from] = [])).push(e.to);
    });
    const nodes = d.nodes.filter((n) => linked[n.id]); if (!nodes.length) return 0;
    const byId = {}; nodes.forEach((n) => { byId[n.id] = n; });
    const across = (n) => (down ? n.w : n.h), along = (n) => (down ? n.h : n.w);
    const size = {}, depthSize = [];
    const measure = (id, depth) => {
        const n = byId[id]; depthSize[depth] = Math.max(depthSize[depth] || 0, along(n));
        const c = (kids[id] || []).map((k) => measure(k, depth + 1));
        const sum = c.reduce((t, v) => t + v, 0) + gap * Math.max(0, c.length - 1);
        return (size[id] = Math.max(across(n), sum));
    };
    const roots = nodes.filter((n) => parent[n.id] == null).sort((a, b) => (down ? a.x - b.x : a.y - b.y));
    roots.forEach((r) => measure(r.id, 0));
    const start = bounds({ nodes: nodes, edges: [] }), levelPos = []; let acc = down ? start.y : start.x;
    depthSize.forEach((s, i) => { levelPos[i] = acc; acc += s + levelGap; });
    const place = (id, from, depth) => {
        const n = byId[id], c = kids[id] || [];
        const pos = from + (size[id] - across(n)) / 2, lv = levelPos[depth] + (depthSize[depth] - along(n)) / 2;
        if (down) { n.x = r2(pos); n.y = r2(lv); } else { n.y = r2(pos); n.x = r2(lv); }
        const sum = c.reduce((t, k) => t + size[k], 0) + gap * Math.max(0, c.length - 1);
        let p = from + (size[id] - sum) / 2;
        c.forEach((k) => { place(k, p, depth + 1); p += size[k] + gap; });
    };
    let cursor = down ? start.x : start.y;
    roots.forEach((r) => { place(r.id, cursor, 0); cursor += size[r.id] + gap * 2; });
    d.edges.forEach((e) => { if (parent[e.to] === e.from) { e.fromSide = down ? "bottom" : "right"; e.toSide = down ? "top" : "left"; } });
    return nodes.length;
}

/* ===== text ===== */
let _ctx = null;
function measureCtx() { if (!_ctx) _ctx = document.createElement("canvas").getContext("2d"); return _ctx; }
function cssFont(it) { return (it.italic ? "italic " : "") + (it.bold ? "700 " : "400 ") + it.fontSize + "px " + JSON.stringify(it.family) + ", sans-serif"; }
/* Text -> lines no wider than maxWidth (words kept whole; a word longer than the line is cut). */
function wrapText(text, it, maxWidth) {
    const ctx = measureCtx(); ctx.font = cssFont(it);
    const lines = [];
    String(text).split("\n").forEach((par) => {
        let ln = "";
        par.split(/\s+/).filter(Boolean).forEach((word) => {
            const tryLine = ln ? ln + " " + word : word;
            if (ctx.measureText(tryLine).width <= maxWidth || !ln) {
                ln = tryLine;
                while (ctx.measureText(ln).width > maxWidth && ln.length > 1) {
                    let cut = ln.length - 1; while (cut > 1 && ctx.measureText(ln.slice(0, cut)).width > maxWidth) cut--;
                    lines.push(ln.slice(0, cut)); ln = ln.slice(cut);
                }
            } else { lines.push(ln); ln = word; }
        });
        lines.push(ln);
    });
    return lines;
}
function textWidth(text, it) { const ctx = measureCtx(); ctx.font = cssFont(it); return ctx.measureText(text).width; }
const LABEL_SIDE = 40;                                                                  // how far a label under a pictogram may reach to each side
/* The label of a symbol drawn outside it: its reference (R1), its value (10 kΩ) and its text, one per line. */
let refText = null;                                                                    // how a reference is written on the drawing (the schematic editor: the unit of a package, "U1A")
function setRefText(fn) { refText = typeof fn === "function" ? fn : null; }
function labelText(n) { return [refText && n.ref ? refText(n) : n.ref, n.value, n.text].filter(Boolean).join("\n"); }
/* Where the text of a symbol with an outside label goes: under it, above it, or to its right (an "auto" label of an
   electrical symbol: above while it lies horizontally, to the right when it is turned). */
function labelPlace(n) {
    let mode = SHAPES[n.type].label; if (!mode) return null;
    if (mode === "auto") mode = n.rot % 180 ? "right" : "above";
    const lt = labelText(n), lh = n.fontSize * 1.25, lines = lt ? wrapText(lt, n, mode === "right" ? 180 : n.w + 2 * LABEL_SIDE) : [];
    const w = lines.length ? Math.max.apply(null, lines.map((l) => textWidth(l, n))) : 0, hgt = lines.length * lh;
    if (mode === "right") return { mode: mode, lines: lines, top: n.y + n.h / 2 - hgt / 2, x: n.x + n.w + 6, align: "left", box: { x: n.x + n.w + 6, y: n.y + n.h / 2 - hgt / 2, w: w, h: hgt } };
    const top = mode === "above" ? n.y - 4 - hgt : n.y + n.h + 4;
    return { mode: mode, lines: lines, top: top, x: n.x + n.w / 2, align: "center", box: { x: n.x + n.w / 2 - w / 2, y: top, w: w, h: hgt } };
}
/* The box of a node its text is kept in (the page puts its text field there too). */
function textBox(n) {
    const sh = SHAPES[n.type], lp = sh.label ? labelPlace(n) : null, lh2 = Math.max(n.fontSize * 1.25 * 2, 24);
    if (lp && lp.mode === "below") return { x: n.x - LABEL_SIDE, y: n.y + n.h + 4, w: n.w + 2 * LABEL_SIDE, h: lh2 };
    if (lp && lp.mode === "above") return { x: n.x - LABEL_SIDE, y: n.y - 4 - lh2, w: n.w + 2 * LABEL_SIDE, h: lh2 };
    if (lp && lp.mode === "right") return { x: n.x + n.w + 6, y: n.y + n.h / 2 - lh2 / 2, w: 180, h: lh2 };
    if (sh.container === "top") return { x: n.x + 4, y: n.y, w: n.w - 8, h: BAND };
    if (sh.container === "left") return { x: n.x, y: n.y + 4, w: BAND, h: n.h - 8 };
    if (sh.textBox) { const b = sh.textBox(n.w, n.h); return { x: n.x + b[0], y: n.y + b[1], w: b[2], h: b[3] }; }
    let i = sh.inset; const k = n.rot / 90;
    for (let j = 0; j < k; j++) i = [i[3], i[0], i[1], i[2]];                            // the free margins turn with the shape
    return { x: n.x + n.w * i[0], y: n.y + n.h * i[1], w: n.w * (1 - i[0] - i[2]), h: n.h * (1 - i[1] - i[3]) };
}
/* Everything a node takes in the picture: its box and a label outside it. */
function visualBox(n) {
    const b = nodeBox(n);
    if (!SHAPES[n.type].label || !labelText(n)) return b;
    return unionBox(b, labelPlace(n).box);
}

/* ===== colors left to the drawing ("auto") =====
   They are chosen to read on the page: its color, or, for a transparent page, the surface it is seen on — the app's light
   or dark theme, setTheme({ surface }) (white until set), or opts.surface of one drawing (printing: white paper). On a
   light page they are the colors of before (dark lines and text, white shapes, light grey bands); on a dark page light
   lines and text, shapes a little lighter than the page. A text inside a filled shape reads on that fill. */
let surface = "#ffffff";
/* "#rgb", "#rrggbb" or "rgb(…)" -> "#rrggbb"; null for anything else and for a see-through color */
function hex6(c) {
    c = String(c == null ? "" : c).trim().toLowerCase();
    let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
    if (m) return "#" + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
    if (/^#[0-9a-f]{6}$/.test(c)) return c;
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(c);
    if (!m || (m[4] != null && parseFloat(m[4]) / (/%$/.test(m[4]) ? 100 : 1) < 0.5)) return null;
    return "#" + [m[1], m[2], m[3]].map((v) => ("0" + Math.round(Math.min(255, +v)).toString(16)).slice(-2)).join("");
}
/* The surface a transparent page is seen on (the app's theme): setTheme({ surface: "#212529" }) -> { surface } */
function setTheme(o) { const v = hex6(o && o.surface); if (v) surface = v; return { surface: surface }; }
const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function luminance(h) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, c = rgbOf(h);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function mix(a, b, k) { const x = rgbOf(a), y = rgbOf(b); return "#" + x.map((v, i) => ("0" + Math.round(v + (y[i] - v) * k).toString(16)).slice(-2)).join(""); }
const INK_LIGHT_PAGE = { stroke: "#1f2937", text: "#111827", fill: "#ffffff", band: "#f3f4f6", sheet: "#000000" }, TEXT_DARK_PAGE = "#f3f4f6";
/* the text color ("auto") that reads on this color */
function textOn(bg) { const L = luminance(bg); return contrast(L, luminance(INK_LIGHT_PAGE.text)) >= contrast(L, luminance(TEXT_DARK_PAGE)) ? INK_LIGHT_PAGE.text : TEXT_DARK_PAGE; }
/* the page as a drawing sees it: { paper, dark, stroke, text, fill, band, sheet } — "auto" on that page */
function palette(d, opts) {
    const paper = d.page.transparent ? (hex6(opts && opts.surface) || surface) : d.page.background;
    if (textOn(paper) === INK_LIGHT_PAGE.text) return Object.assign({ paper: paper, dark: false }, INK_LIGHT_PAGE);
    return { paper: paper, dark: true, stroke: "#e5e7eb", text: TEXT_DARK_PAGE, fill: mix(paper, "#ffffff", 0.08), band: mix(paper, "#ffffff", 0.16), sheet: TEXT_DARK_PAGE };
}
/* an item's colors as they are drawn ("auto" replaced): { fill, stroke, textColor, under } for a node, { stroke, textColor,
   under } for a connector; under: the color its text is seen on */
function inked(it, pal) {
    const sh = it.type ? SHAPES[it.type] : null, stroke = it.stroke === "auto" ? pal.stroke : it.stroke;
    if (!sh) return { stroke: stroke, textColor: it.textColor === "auto" ? textOn(pal.paper) : it.textColor, under: pal.paper };
    const fill = it.fill === "auto" ? (sh.container ? pal.band : pal.fill) : it.fill;
    // a text item, a label outside its symbol, a picture or a shape without fill: the text is on the page
    const onFill = !sh.plain && !sh.label && !sh.image && fill !== "none";
    const under = onFill ? mix(pal.paper, fill, it.opacity == null ? 1 : it.opacity) : pal.paper;
    return { fill: fill, stroke: stroke, textColor: it.textColor === "auto" ? textOn(under) : it.textColor, under: under };
}
/* colorsOf(diagram, nodeOrEdge, opts?) -> the item's colors as they are drawn (for a page's color fields) */
function colorsOf(d, it, opts) { return inked(it, palette(d, opts)); }
/* the sheet's lines and texts ("auto"): black on a light page, light on a dark one */
function sheetInk(p, pal) {
    if (p.stroke !== "auto" && p.fill !== "auto") return p;
    return Object.assign({}, p, p.stroke === "auto" ? { stroke: pal.sheet } : null, p.fill === "auto" ? { fill: pal.sheet } : null);
}

/* ===== drawing ===== */
function arrowHeads(kind, tip, angle, e, paper) {
    const s = 6 + e.strokeWidth * 2.5, cos = Math.cos(angle), sin = Math.sin(angle);
    const at = (l, w) => `${r2(tip.x - cos * l + sin * w)} ${r2(tip.y - sin * l - cos * w)}`;
    const mk = (d, fill) => ({ type: "path", id: e.id, d: d, fill: fill, stroke: e.stroke, strokeWidth: e.strokeWidth, join: "round", cap: "round" });
    const tri = `M${at(0, 0)}L${at(s, s * 0.5)}L${at(s, -s * 0.5)}Z`, dia = `M${at(0, 0)}L${at(s * 0.7, s * 0.4)}L${at(s * 1.4, 0)}L${at(s * 0.7, -s * 0.4)}Z`;
    const bar = (l) => `M${at(l, s * 0.55)}L${at(l, -s * 0.55)}`, crow = `M${at(0, s * 0.55)}L${at(s, 0)}L${at(0, -s * 0.55)}`;
    const ring = (l, r) => { const cx = tip.x - cos * l, cy = tip.y - sin * l; return `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 1 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 1 ${r2(cx - r)} ${r2(cy)}Z`; };
    switch (kind) {
        case "arrow": return [mk(`M${at(s, s * 0.5)}L${at(0, 0)}L${at(s, -s * 0.5)}`, "none")];
        case "triangle": return [mk(tri, e.stroke)];
        case "hollowTriangle": return [mk(tri, paper)];
        case "diamond": return [mk(dia, e.stroke)];
        case "hollowDiamond": return [mk(dia, paper)];
        case "circle": return [mk(ring(s * 0.4, s * 0.4), e.stroke)];
        case "one": return [mk(bar(s * 0.7), "none")];
        case "onlyOne": return [mk(bar(s * 0.6) + bar(s * 1.1), "none")];
        case "many": return [mk(crow, "none")];
        case "oneMany": return [mk(crow + bar(s * 1.35), "none")];
        case "zeroOne": return [mk(bar(s * 0.6), "none"), mk(ring(s * 1.35, s * 0.35), paper)];
        case "zeroMany": return [mk(crow, "none"), mk(ring(s * 1.4, s * 0.35), paper)];
    }
    return [];
}
function textPrims(it, lines, top, anchorX, align, id, more) {
    const lh = it.fontSize * 1.25;
    return lines.map((ln, i) => Object.assign({ type: "text", id: id, text: ln, x: r2(anchorX), y: r2(top + lh * i + lh / 2), anchor: align === "left" ? "start" : align === "right" ? "end" : "middle",
        fill: it.textColor, size: it.fontSize, family: it.family, bold: it.bold, italic: it.italic }, more));
}
function nodeText(n, out, late, paper) {
    const sh = SHAPES[n.type], lh = n.fontSize * 1.25, b = textBox(n);
    if (sh.label) {                                                                      // drawn after the connectors, on a patch of the page color, so a line never strikes it through
        const lp = labelPlace(n), bx = lp.box;
        if (paper) late.push({ type: "path", id: n.id, d: rectPath(0, 0, bx.w + 6, bx.h), tf: [r2(bx.x - 3), r2(bx.y), 0, 0, 0], fill: paper, stroke: "none", strokeWidth: 0 });
        textPrims(n, lp.lines, lp.top, lp.x, lp.align, n.id).forEach((p) => late.push(p)); return;
    }
    if (sh.container === "left") {                                                       // the title reads upwards along the band
        const cx = n.x + BAND / 2, cy = n.y + n.h / 2, ln = wrapText(n.text, n, Math.max(10, n.h - 8))[0];
        out.push({ type: "text", id: n.id, text: ln, x: r2(cx), y: r2(cy), anchor: "middle", fill: n.textColor, size: n.fontSize, family: n.family, bold: n.bold, italic: n.italic, turn: -90 });
        return;
    }
    if (sh.text === "class") {                                                           // compartments: the first one centred and bold, the others to the left
        let y = n.y + 6; const parts = [[]];
        n.text.split("\n").forEach((ln) => { if (ln.trim() === "--") parts.push([]); else parts[parts.length - 1].push(ln); });
        parts.forEach((part, i) => {
            if (i) { out.push({ type: "path", id: n.id, d: line([n.x, y], [n.x + n.w, y]), fill: "none", stroke: n.stroke, strokeWidth: Math.max(1, n.strokeWidth / 2) }); y += 6; }
            const it = i ? n : Object.assign({}, n, { bold: true });
            part.forEach((raw) => wrapText(raw, it, Math.max(10, b.w)).forEach((ln) => {
                if (y + lh <= n.y + n.h + 0.5) textPrims(it, [ln], y, i ? b.x : n.x + n.w / 2, i ? "left" : "center", n.id).forEach((p) => out.push(p));
                y += lh;
            }));
            y += 6;
        });
        return;
    }
    const lines = wrapText(n.text, n, Math.max(10, b.w)), th = lines.length * lh;
    const ax = n.align === "left" ? b.x : n.align === "right" ? b.x + b.w : b.x + b.w / 2;
    textPrims(n, lines, b.y + (b.h - th) / 2, ax, n.align, n.id, sh.underline ? { underline: true } : null).forEach((p) => out.push(p));
}
/* The whole diagram as a flat list of primitives in drawing order:
     { type: "path", id, d, tf, fill, fillOpacity, stroke, strokeWidth, dash, join, cap }   tf: [tx, ty, angle, ox, oy], see placement()
     { type: "text", id, text, x, y, anchor, fill, size, family, bold, italic, underline, turn }   y is the middle of the line
     { type: "image", id, href, w, h, tf }
   opts.skipText: id of the item whose text is being edited on the page (not drawn). */
function primitives(d, opts) {
    opts = opts || {}; const out = [], late = [], pal = palette(d, opts), paper = pal.paper;
    if (!opts.ids && !opts.noSheet) { const dec = decoration(d); if (dec && dec.prims) dec.prims.forEach((p) => out.push(sheetInk(p, pal))); }   // the sheet first, under everything
    d.nodes.forEach((n0) => {
        const n = Object.assign({}, n0, inked(n0, pal));                                 // its colors as drawn
        const sh = SHAPES[n.type], l = localSize(n), w = l[0], h = l[1], tf = placement(n);
        const stroke = n.strokeWidth > 0 ? n.stroke : "none", sw = n.strokeWidth * (sh.thick || 1), dash = DASHES[n.dash];
        const part = (dd, fill, more) => { if (dd) out.push(Object.assign({ type: "path", id: n.id, d: dd, tf: tf, fill: fill, stroke: stroke, strokeWidth: sw, dash: dash, join: "round" }, more)); };
        if (sh.image) out.push({ type: "image", id: n.id, href: n.src, w: w, h: h, tf: tf });
        if (sh.container) {
            part(sh.path(w, h), "none");
            part(sh.container === "top" ? rectPath(0, 0, w, Math.min(BAND, h)) : rectPath(0, 0, Math.min(BAND, w), h), n.fill, { fillOpacity: n.opacity });
        } else if (sh.image) part(sh.path(w, h), "none");
        else if (!sh.plain) {
            part(sh.path(w, h), n.fill, Object.assign({ fillOpacity: n.opacity }, sh.noStroke ? { stroke: "none" } : null));
            if (sh.solid) part(sh.solid(w, h), n.stroke, { stroke: "none" });
            if (sh.extra && stroke !== "none") part(sh.extra(w, h), "none", Object.assign({ cap: "round" }, sh.extraDash ? { dash: sh.extraDash } : null));
            if (sh.glyphs) sh.glyphs(w, h).forEach((g) => {                               // letters inside the symbol, upright whatever the turn
                const at = turn(n, [g[1], g[2]]), k = n.rot / 90, flip = k === 2;
                const anchor = g[4] === "middle" || k % 2 ? "middle" : (flip ? (g[4] === "start" ? "end" : "start") : g[4]);
                out.push({ type: "text", id: n.id, text: g[0], x: at.x, y: at.y, anchor: anchor, fill: n.stroke, size: r2(g[3]), family: n.family, bold: false, italic: false });
            });
        }
        if ((sh.label ? labelText(n) : n.text) && opts.skipText !== n.id) nodeText(n, out, late, d.page.transparent ? null : d.page.background);
    });
    d.edges.forEach((e0) => {
        const r = route(d, e0); if (!r) return;
        const e = Object.assign({}, e0, inked(e0, pal));
        out.push({ type: "path", id: e.id, d: r.d, fill: "none", stroke: e.stroke, strokeWidth: e.strokeWidth, dash: DASHES[e.dash], join: "round", cap: "round" });
        arrowHeads(e.startArrow, r.start, r.startAngle, e, paper).concat(arrowHeads(e.endArrow, r.end, r.endAngle, e, paper)).forEach((p) => out.push(p));
        if (e.text && opts.skipText !== e.id) {
            const lines = e.text.split("\n").slice(0, 6), lh = e.fontSize * 1.25, w = Math.max.apply(null, lines.map((l) => textWidth(l, e))) + 8, hgt = lines.length * lh + 4;
            if (!d.page.transparent) out.push({ type: "path", id: e.id, d: rectPath(0, 0, w, hgt), tf: [r2(r.label.x - w / 2), r2(r.label.y - hgt / 2), 0, 0, 0], fill: d.page.background, stroke: "none", strokeWidth: 0 });
            textPrims(e, lines, r.label.y - (lines.length * lh) / 2, r.label.x, "center", e.id).forEach((p) => out.push(p));
        }
    });
    junctions(d).forEach((j) => out.push({ type: "path", id: j.id, d: P("M", j.x - j.r, j.y, "A", j.r, j.r, 0, 1, 1, j.x + j.r, j.y, "A", j.r, j.r, 0, 1, 1, j.x - j.r, j.y, "Z"), fill: j.fill === "auto" ? pal.stroke : j.fill, stroke: "none", strokeWidth: 0 }));
    return out.concat(late);
}
/* The area a picture of the diagram covers: the box around everything (labels under pictograms too) plus the page padding. */
/* A page's sheet (the schematic editor's frame and title block): setDecorations(fn), fn(diagram) -> null or
   { prims, box } — primitives drawn under the diagram, and the sheet's box (box.mm: its size in millimetres, the page
   size of a PDF). A picture of the whole diagram is then the sheet; a picture of a selection is not. */
let decorate = null;
function setDecorations(fn) { decorate = typeof fn === "function" ? fn : null; }
function decoration(d) { if (!decorate) return null; try { return decorate(d) || null; } catch (_) { return null; } }
function decorationBox(d) { const dec = decoration(d); return dec && dec.box ? dec.box : null; }
function exportBox(d, ids) {
    if (!ids) { const sb = decorationBox(d); if (sb) return Object.assign({}, sb); }
    let b = bounds(d, ids);
    d.nodes.forEach((n) => { if (!ids || ids.indexOf(n.id) >= 0) b = unionBox(b, visualBox(n)); });
    const im = d.page.image;
    if (!ids && im && im.w && im.h) { const k = Math.min(1, 1200 / Math.max(im.w, im.h)); b = unionBox(b, { x: 0, y: 0, w: im.w * k, h: im.h * k }); }   // the page's picture: its area at its own size (at most 1200 px)
    b = b || { x: 0, y: 0, w: 200, h: 120 }; const p = d.page.padding;
    return { x: Math.floor(b.x - p), y: Math.floor(b.y - p), w: Math.ceil(b.w + 2 * p), h: Math.ceil(b.h + 2 * p) };
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function tfAttr(tf) {
    if (!tf) return "";
    const p = [];
    if (tf[0] || tf[1]) p.push(`translate(${tf[0]} ${tf[1]})`);
    if (tf[2]) p.push(`rotate(${tf[2]})`);
    if (tf[3] || tf[4]) p.push(`translate(${tf[3]} ${tf[4]})`);
    return p.length ? ` transform="${p.join(" ")}"` : "";
}
function primToSVG(p) {
    if (p.type === "text") {
        return `<text x="${p.x}" y="${p.y}" text-anchor="${p.anchor}" dominant-baseline="central" fill="${p.fill}" font-family="${esc(JSON.stringify(p.family))}, sans-serif" font-size="${p.size}"` +
            (p.bold ? ' font-weight="700"' : "") + (p.italic ? ' font-style="italic"' : "") + (p.underline ? ' text-decoration="underline"' : "") +
            (p.turn ? ` transform="rotate(${p.turn} ${p.x} ${p.y})"` : "") + ` xml:space="preserve">${esc(p.text)}</text>`;
    }
    if (p.type === "image") return `<image href="${esc(p.href)}" width="${p.w}" height="${p.h}" preserveAspectRatio="none"${tfAttr(p.tf)}/>`;
    return `<path d="${p.d}"${tfAttr(p.tf)} fill="${p.fill}"` + (p.fillOpacity != null && p.fillOpacity < 1 && p.fill !== "none" ? ` fill-opacity="${p.fillOpacity}"` : "") + ` stroke="${p.stroke}"` +
        (p.stroke !== "none" ? ` stroke-width="${p.strokeWidth}"` + (p.dash ? ` stroke-dasharray="${p.dash.join(" ")}"` : "") + (p.join ? ` stroke-linejoin="${p.join}"` : "") + (p.cap ? ` stroke-linecap="${p.cap}"` : "") : "") + "/>";
}
function onlyIds(prims, ids) { return ids ? prims.filter((p) => ids.indexOf(p.id) >= 0) : prims; }
/* The primitives as SVG elements, without the <svg> around them (the page puts them into its own <svg>). */
function markup(d, opts) { return primitives(d, opts).map(primToSVG).join(""); }
/* The page's picture (page.image) as SVG elements filling the box; "" when there is none. id: the id of the tile pattern. */
function pageImageMarkup(d, box, id) {
    const im = d.page && d.page.image; if (!im) return "";
    const op = im.opacity < 1 ? ` opacity="${im.opacity}"` : "", href = esc(im.src);
    if (im.fit === "tile") {
        const w = im.w || 200, h = im.h || 200; id = id || "dePageTile";
        return `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" x="${box.x}" y="${box.y}" width="${w}" height="${h}"><image href="${href}" width="${w}" height="${h}"/></pattern></defs>` +
            `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#${id})"${op}/>`;
    }
    const par = im.fit === "stretch" ? "none" : im.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice";
    return `<image href="${href}" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="${par}"${op}/>`;
}
/* The page's picture drawn on a canvas into the box (if loadImages has decoded it). */
function drawPageImage(ctx, d, box) {
    const im = d.page && d.page.image, pic = im && pictures.get(im.src); if (!pic || !pic.width) return;
    ctx.save(); ctx.globalAlpha = im.opacity; ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
    const iw = pic.naturalWidth || pic.width, ih = pic.naturalHeight || pic.height;
    if (im.fit === "tile") {
        const w = im.w || 200, h = im.h || 200, c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); c.getContext("2d").drawImage(pic, 0, 0, c.width, c.height);
        const pat = ctx.createPattern(c, "repeat"); pat.setTransform(new DOMMatrix([w / c.width, 0, 0, h / c.height, box.x, box.y]));
        ctx.fillStyle = pat; ctx.fillRect(box.x, box.y, box.w, box.h);
    } else if (im.fit === "stretch") ctx.drawImage(pic, box.x, box.y, box.w, box.h);
    else {
        const k = (im.fit === "contain" ? Math.min : Math.max)(box.w / iw, box.h / ih), w = iw * k, h = ih * k;
        ctx.drawImage(pic, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
    }
    ctx.restore();
}
/* The diagram as an SVG document (a string). opts: ids (only these items), background (false: none even if the page
   has one), box (the area, default exportBox). */
function toSVG(d, opts) {
    opts = opts || {};
    const box = opts.box || exportBox(d, opts.ids);
    const bg = opts.background !== false && !d.page.transparent ? `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${d.page.background}"/>` : "";
    const size = box.mm ? `width="${box.mm[0]}mm" height="${box.mm[1]}mm"` : `width="${box.w}" height="${box.h}"`;   // a sheet: its paper size
    const pic = opts.background !== false ? pageImageMarkup(d, box) : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" ${size} viewBox="${box.x} ${box.y} ${box.w} ${box.h}">` + bg + pic + onlyIds(primitives(d, opts), opts.ids).map(primToSVG).join("") + "</svg>";
}
/* Pictures are decoded once and kept: a canvas can only draw a decoded picture. */
const pictures = new Map();
function loadImages(d) {
    const srcs = d.nodes.filter((n) => n.type === "image" && n.src).map((n) => n.src);
    if (d.page && d.page.image) srcs.push(d.page.image.src);
    return Promise.all(srcs.map((src) => {
        if (!pictures.has(src)) {
            pictures.set(src, new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }));
        }
        return Promise.resolve(pictures.get(src)).then((im) => { if (im) pictures.set(src, im); return im; });
    }));
}
function drawPrimitives(ctx, prims) {
    prims.forEach((p) => {
        ctx.save();
        if (p.type === "text") {
            ctx.font = cssFont({ italic: p.italic, bold: p.bold, fontSize: p.size, family: p.family });
            ctx.fillStyle = p.fill; ctx.textBaseline = "middle"; ctx.textAlign = p.anchor === "start" ? "left" : p.anchor === "end" ? "right" : "center";
            if (p.turn) { ctx.translate(p.x, p.y); ctx.rotate(p.turn * Math.PI / 180); ctx.translate(-p.x, -p.y); }
            ctx.fillText(p.text, p.x, p.y);
            if (p.underline) {
                const w = ctx.measureText(p.text).width, x0 = p.anchor === "start" ? p.x : p.anchor === "end" ? p.x - w : p.x - w / 2, y = p.y + p.size * 0.58;
                ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(1, p.size / 14); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); ctx.stroke();
            }
        } else {
            const tf = p.tf;
            if (tf) { ctx.translate(tf[0], tf[1]); if (tf[2]) ctx.rotate(tf[2] * Math.PI / 180); ctx.translate(tf[3], tf[4]); }
            if (p.type === "image") { const im = pictures.get(p.href); if (im && im.width) ctx.drawImage(im, 0, 0, p.w, p.h); ctx.restore(); return; }
            const path = new Path2D(p.d);
            if (p.fill && p.fill !== "none") { ctx.globalAlpha = p.fillOpacity != null ? p.fillOpacity : 1; ctx.fillStyle = p.fill; ctx.fill(path); ctx.globalAlpha = 1; }
            if (p.stroke && p.stroke !== "none" && p.strokeWidth > 0) {
                ctx.strokeStyle = p.stroke; ctx.lineWidth = p.strokeWidth; ctx.setLineDash(p.dash || []); ctx.lineJoin = p.join || "miter"; ctx.lineCap = p.cap || "butt"; ctx.stroke(path);
            }
        }
        ctx.restore();
    });
}
/* The diagram drawn on a new canvas. opts: scale (default 2), ids, background (false: transparent), box.
   Pictures are drawn if loadImages(diagram) has finished before. */
function toCanvas(d, opts) {
    opts = opts || {};
    const scale = num(opts.scale, 2, 0.25, 8), box = opts.box || exportBox(d, opts.ids);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(box.w * scale)); canvas.height = Math.max(1, Math.round(box.h * scale));
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale); ctx.translate(-box.x, -box.y);
    if (opts.background !== false && !d.page.transparent) { ctx.fillStyle = d.page.background; ctx.fillRect(box.x, box.y, box.w, box.h); }
    if (opts.background !== false) drawPageImage(ctx, d, box);
    drawPrimitives(ctx, onlyIds(primitives(d, opts), opts.ids));
    return canvas;
}
function canvasBlob(canvas, mime, quality) {
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("diagram-editor: the picture could not be encoded"))), mime, quality));
}
/* Loads the font files of every family the diagram uses (so drawing and measuring use the real fonts). */
async function loadFonts(d) {
    const want = {};
    d.nodes.concat(d.edges).forEach((it) => { if (it.text) want[it.family + "|" + (it.bold ? 1 : 0) + "|" + (it.italic ? 1 : 0)] = it; });
    await Promise.all(Object.keys(want).map((k) => textFontData.useFamily(want[k].family, { bold: want[k].bold, italic: want[k].italic }).catch(() => null)));
    try { await Promise.all(Object.keys(want).map((k) => document.fonts.load(cssFont(want[k])))); } catch (_) {}
}
const FORMATS = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", tiff: "image/tiff", bmp: "image/bmp", svg: "image/svg+xml",
    pdf: "application/pdf", pdfSheets: "application/pdf", json: "application/json" };
const SHEET = { w: 595.28, h: 841.89, margin: 28.35, overlap: 28.35 };                  // A4 in points; 10 mm margin, 10 mm shared by neighbouring sheets
/* a picture of a format without transparency: a transparent page gets the surface it is seen on (as on the screen) */
const opaque = (d, opts) => Object.assign({}, d, { page: Object.assign({}, d.page, { transparent: false, background: palette(d, opts).paper }) });
/* How a diagram is cut into A4 sheets at its real size (1 px = 0.75 pt): { landscape, cols, rows, tile: [w, h] in px }.
   The orientation that needs fewer sheets wins. */
function sheetPlan(box) {
    const plan = (land) => {
        const pw = (land ? SHEET.h : SHEET.w) - 2 * SHEET.margin, ph = (land ? SHEET.w : SHEET.h) - 2 * SHEET.margin, o = SHEET.overlap;
        const need = (len, sheet) => (len <= sheet ? 1 : 1 + Math.ceil((len - sheet) / (sheet - o)));
        const cols = need(box.w * 0.75, pw), rows = need(box.h * 0.75, ph);
        return { landscape: land, cols: cols, rows: rows, tile: [pw / 0.75, ph / 0.75], step: [(pw - o) / 0.75, (ph - o) / 0.75] };
    };
    const a = plan(false), b = plan(true);
    return b.cols * b.rows < a.cols * a.rows ? b : a;
}
/* The diagram as a file -> Blob. format:
     png | jpeg | webp        encoded by the browser         gif | tiff | bmp   through image-forge (ImageMagick)
     svg                      the vector drawing             json               the diagram itself
     pdf                      one page of the picture's size per diagram; opts.pages: several diagrams -> several pages
     pdfSheets                the diagram at its real size on as many A4 sheets as it needs, neighbours sharing 10 mm
   opts: scale, ids (only these items), box; size (pdf): { width, height, fit } - every page that size (see sizedBox).
   opts.surface: what a transparent page is seen on (default: setTheme's). JPEG, GIF, BMP and PDF have no transparency: the
   page background, or for a transparent page that surface, is painted. */
async function toBlob(d, format, opts) {
    opts = Object.assign({}, opts);
    if (!FORMATS[format]) throw new Error("diagram-editor: unknown format " + format);
    if (format === "json") return new Blob([JSON.stringify(serialize(d), null, 1)], { type: FORMATS.json });
    if (format === "svg") return new Blob([toSVG(d, opts)], { type: FORMATS.svg });
    const list = (format === "pdf" && Array.isArray(opts.pages) && opts.pages.length ? opts.pages : [d]).map((x) => (/^(jpeg|gif|bmp|pdf|pdfSheets)$/.test(format) ? opaque(x, opts) : x));
    await Promise.all(list.map((x) => Promise.all([loadFonts(x), loadImages(x)])));
    d = list[0];
    if (/^(png|jpeg|webp)$/.test(format)) return canvasBlob(toCanvas(d, opts), FORMATS[format], 0.92);
    if (/^(gif|tiff|bmp)$/.test(format)) return new Blob([await forgeEncode(toCanvas(d, opts).toDataURL("image/png"), format.toUpperCase())], { type: FORMATS[format] });
    const { jsPDF } = await import("jspdf");
    if (format === "pdfSheets") {
        const box = opts.box || exportBox(d, opts.ids), plan = sheetPlan(box), m = SHEET.margin;
        const pdf = new jsPDF({ orientation: plan.landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
        for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.cols; c++) {
            if (r || c) pdf.addPage("a4", plan.landscape ? "landscape" : "portrait");
            const tile = { x: box.x + c * plan.step[0], y: box.y + r * plan.step[1], w: plan.tile[0], h: plan.tile[1] };
            pdf.addImage(toCanvas(d, Object.assign({}, opts, { box: tile, scale: num(opts.scale, 2, 1, 4) })).toDataURL("image/jpeg", 0.92), "JPEG", m, m, tile.w * 0.75, tile.h * 0.75);
        }
        return pdf.output("blob");
    }
    let pdf = null;
    list.forEach((x, i) => {
        const box = (i === 0 && opts.box) || exportBox(x, i === 0 ? opts.ids : null), pt = 72 / 25.4;
        let w = box.mm ? box.mm[0] * pt : box.w * 0.75, h = box.mm ? box.mm[1] * pt : box.h * 0.75;      // CSS px -> pt; a sheet: its paper size
        let draw = Object.assign({}, opts, i ? { ids: null, box: null } : null);
        if (opts.size) { const f = sizedBox(box, opts.size); w = f.w * 0.75; h = f.h * 0.75; draw = Object.assign(draw, { box: f.box, scale: f.scale }); }
        const o = w >= h ? "landscape" : "portrait";
        if (!pdf) pdf = new jsPDF({ orientation: o, unit: "pt", format: [w, h] }); else pdf.addPage([w, h], o);
        pdf.addImage(toCanvas(x, draw).toDataURL("image/png"), "PNG", 0, 0, w, h);
    });
    return pdf.output("blob");
}
/* A page of the size asked for, opts.size = { width, height (CSS px), fit }: the part of the diagram drawn on it and the
   page itself. fit "contain": the whole diagram, the page background around it; "cover": the page filled, what sticks out
   cut off evenly; "fill": the diagram stretched to the page; "inside" (the default): the diagram's proportions, at most
   that size. Drawn at twice the page's pixels (at most 8000 px a side). */
function sizedBox(box, size) {
    const W = Math.max(1, +size.width || box.w), H = Math.max(1, +size.height || box.h), fit = size.fit || "inside";
    const sx = W / box.w, sy = H / box.h, k = Math.min(2, 8000 / Math.max(W, H));
    if (fit === "fill") return { w: W, h: H, box: box, scale: Math.max(sx, sy) * k };
    if (fit === "contain" || fit === "cover") {
        const s = fit === "contain" ? Math.min(sx, sy) : Math.max(sx, sy), bw = W / s, bh = H / s;
        return { w: W, h: H, box: { x: box.x + (box.w - bw) / 2, y: box.y + (box.h - bh) / 2, w: bw, h: bh }, scale: s * k };
    }
    const s = Math.min(sx, sy);
    return { w: Math.max(1, Math.round(box.w * s)), h: Math.max(1, Math.round(box.h * s)), box: box, scale: s * k };
}

/* ===== project: several diagrams (pages) ===== */
/* A page's own shapes (the schematic editor's components) are registered before a project's diagrams are read:
   setProjectHook(fn) is called with every project normalizeProject() reads; registerShape(type, shape) adds a shape. */
let projectHook = null;
function setProjectHook(fn) { projectHook = typeof fn === "function" ? fn : null; }
function registerShape(type, shape) { SHAPES[type] = shape; return shape; }
function normalizeProject(p) {
    p = p || {};
    if (projectHook) { try { projectHook(p); } catch (_) {} }
    let pages = Array.isArray(p.pages) ? p.pages : (p.diagram || Array.isArray(p.nodes) ? [{ name: "", diagram: p.diagram || p }] : []);
    pages = pages.slice(0, 50).map((x) => ({ name: str(x && x.name, 60), diagram: normalize(x && x.diagram) }));
    if (!pages.length) pages = [{ name: "", diagram: createDiagram() }];
    const out = { version: 2, pages: pages, current: Math.round(num(p.current, 0, 0, pages.length - 1)) };
    if (p.extra && typeof p.extra === "object" && !Array.isArray(p.extra)) {                // a page's own settings (the schematic editor's simulation), kept as they are
        try { const s = JSON.stringify(p.extra); if (s.length <= 200000) out.extra = JSON.parse(s); } catch (_) {}
    }
    return out;
}
function createProject() { return normalizeProject({}); }
/* What "Save project" writes: a project, or one diagram wrapped as a one-page project. */
function serialize(x) {
    const p = normalizeProject(x && x.pages ? x : { diagram: x });
    return Object.assign({ app: "diagram-editor", version: APP.version, current: p.current, pages: p.pages }, p.extra ? { extra: p.extra } : null);
}
/* A project from a file (text or object); a file of the first version (one diagram) is taken too. */
function parse(data) {
    if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { throw Object.assign(new Error("diagram-editor: the file is not JSON"), { code: "notJson" }); } }
    const ok = data && (Array.isArray(data.pages) ? data.pages.length && data.pages.every((x) => x && x.diagram && Array.isArray(x.diagram.nodes)) : Array.isArray((data.diagram || data).nodes));
    if (!ok) throw Object.assign(new Error("diagram-editor: the file is not a diagram"), { code: "notDiagram" });
    return normalizeProject(data);
}

/* ===== starting diagrams =====
   template(name, texts): texts is the list of labels in the page language (the library has no interface texts);
   missing labels fall back to the English ones below. */
function builder(T) {
    const d = createDiagram();
    return { d: d, N: (t, x, y, i, p) => addNode(d, t, x, y, Object.assign({ text: i == null ? "" : T[i] }, p)), E: (a, b, p) => addEdge(d, a.id, b.id, p) };
}
const plain = { endArrow: "none" };
const TEMPLATES = {
    flowchart: { texts: ["Start", "Enter data", "Is the data valid?", "Process", "Show an error", "End", "Yes", "No"],
        build(T) {
            const { d, N, E } = builder(T);
            const s = N("terminator", 180, 40, 0, { fill: "#dcfce7" }), i = N("parallelogram", 175, 140, 1, { fill: "#e0f2fe" }), q = N("diamond", 170, 250, 2, { w: 160, h: 100, fill: "#fef9c3" }),
                p = N("rect", 180, 400, 3), er = N("rect", 420, 265, 4, { fill: "#fee2e2" }), e = N("terminator", 180, 510, 5, { fill: "#dcfce7" });
            E(s, i); E(i, q); E(q, p, { text: T[6] }); E(q, er, { text: T[7] }); E(er, i, { fromSide: "top", toSide: "right" }); E(p, e);
            return d;
        } },
    swimlane: { texts: ["Customer", "Sales", "Warehouse", "Places an order", "Checks the order", "In stock?", "Picks the goods", "Orders from the supplier", "Ships", "Receives the goods", "Yes", "No"],
        build(T) {
            const { d, N, E } = builder(T);
            [0, 1, 2].forEach((i) => N("pool", 40, 40 + i * 150, i, { w: 760, h: 150 }));
            const a = N("rounded", 100, 85, 3, { fill: "#dbeafe" }), b = N("rect", 100, 230, 4), q = N("diamond", 290, 225, 5, { w: 130, h: 80, fill: "#fef9c3" }), c = N("rect", 300, 385, 6),
                o = N("rect", 480, 235, 7, { fill: "#fee2e2" }), s = N("rect", 480, 385, 8), r = N("rounded", 630, 85, 9, { fill: "#dcfce7" });
            E(a, b); E(b, q); E(q, c, { text: T[10] }); E(q, o, { text: T[11] }); E(o, s); E(c, s); E(s, r, { fromSide: "right", toSide: "bottom" });
            return d;
        } },
    orgchart: { texts: ["Director", "Finance", "Production", "Sales", "Accounting", "Planning", "Workshop", "Quality control", "Retail", "Wholesale"],
        build(T) {
            const { d } = builder(T), N = (i, fill) => addNode(d, "rounded", 0, 0, { text: T[i], fill: fill, w: 130, h: 54 });
            const root = N(0, "#dbeafe"), a = N(1, "#f3f4f6"), b = N(2, "#f3f4f6"), c = N(3, "#f3f4f6");
            [[root, a], [root, b], [root, c], [a, N(4, "#ffffff")], [a, N(5, "#ffffff")], [b, N(6, "#ffffff")], [b, N(7, "#ffffff")], [c, N(8, "#ffffff")], [c, N(9, "#ffffff")]]
                .forEach((p) => addEdge(d, p[0].id, p[1].id, plain));
            layoutTree(d, { direction: "down", gap: 24, levelGap: 50 }); move(d, d.nodes.map((n) => n.id), 40, 40);
            return d;
        } },
    mindmap: { texts: ["Project", "Goals", "Team", "Schedule", "Budget", "Result", "Deadline", "Roles", "Stages", "Costs"],
        build(T) {
            const { d } = builder(T), N = (i, fill, t) => addNode(d, t || "rounded", 0, 0, { text: T[i], fill: fill, w: 120, h: 46 });
            const root = N(0, "#fde68a", "ellipse"); root.w = 140; root.h = 70;
            const fills = ["#dbeafe", "#dcfce7", "#fce7f3", "#ede9fe"];
            [[1, 5, 6], [2, 7], [3, 8], [4, 9]].forEach((g, k) => {
                const b = N(g[0], fills[k]); addEdge(d, root.id, b.id, { kind: "curved", endArrow: "none" });
                g.slice(1).forEach((i) => addEdge(d, b.id, N(i, "#ffffff").id, { kind: "curved", endArrow: "none" }));
            });
            layoutTree(d, { direction: "right", gap: 16, levelGap: 70 }); move(d, d.nodes.map((n) => n.id), 40, 40);
            return d;
        } },
    process: { texts: ["Order", "Payment", "Assembly", "Delivery", "Customer", "Warehouse", "Orders database"],
        build(T) {
            const { d, N, E } = builder(T);
            const a = N("rounded", 40, 120, 0, { fill: "#dbeafe" }), b = N("rounded", 230, 120, 1, { fill: "#dbeafe" }), c = N("rounded", 420, 120, 2, { fill: "#dbeafe" }), e = N("rounded", 610, 120, 3, { fill: "#dcfce7" });
            const u = N("ellipse", 45, 10, 4, { fill: "#fef9c3", h: 60 }), w = N("hexagon", 415, 240, 5, { fill: "#f3f4f6" }), db = N("cylinder", 240, 230, 6, { fill: "#f3f4f6" });
            E(a, b); E(b, c); E(c, e); E(u, a); E(b, db, { dash: "dashed" }); E(w, c, { dash: "dashed" });
            return d;
        } },
    dfd: { texts: ["Customer", "Take the order", "Check the payment", "Ship the goods", "Orders", "Stock", "Bank", "order", "order data", "payment", "confirmation", "goods"],
        build(T) {
            const { d, N, E } = builder(T), flow = (a, b, i, p) => E(a, b, Object.assign({ kind: "straight", text: T[i], endArrow: "arrow" }, p));
            const cu = N("rect", 40, 150, 0, { fill: "#dbeafe" }), p1 = N("circle", 260, 135, 1, { w: 110, h: 110, fill: "#fef9c3" }), p2 = N("circle", 470, 40, 2, { w: 110, h: 110, fill: "#fef9c3" }),
                p3 = N("circle", 470, 250, 3, { w: 110, h: 110, fill: "#fef9c3" }), s1 = N("dataStore", 250, 330, 4, { w: 130 }), s2 = N("dataStore", 680, 275, 5, { w: 110 }), bk = N("rect", 680, 60, 6, { fill: "#dbeafe" });
            flow(cu, p1, 7); flow(p1, s1, 8); flow(p1, p2, 9); flow(p2, bk, 9); flow(p2, p3, 10); flow(s2, p3, 11); flow(p3, cu, 11, { kind: "curved", fromSide: "bottom", toSide: "bottom" });
            return d;
        } },
    umlClass: { texts: ["Customer\n--\n- name: String\n- email: String\n--\n+ placeOrder()", "Order\n--\n- number: int\n- date: Date\n--\n+ total(): Money\n+ pay()", "OrderLine\n--\n- quantity: int\n--\n+ sum(): Money",
        "Product\n--\n- title: String\n- price: Money", "Payment\n--\n- amount: Money\n--\n+ confirm()", "CardPayment", "BankTransfer", "places", "contains"],
        build(T) {
            const { d, N, E } = builder(T), cls = (x, y, i, h) => N("umlClass", x, y, i, { w: 180, h: h, fill: "#fefce8" });
            const cu = cls(40, 40, 0, 130), o = cls(320, 40, 1, 150), l = cls(600, 40, 2, 110), p = cls(600, 230, 3, 95), pay = cls(320, 270, 4, 105), c1 = cls(210, 440, 5, 40), c2 = cls(430, 440, 6, 40);
            E(cu, o, { kind: "straight", endArrow: "arrow", text: T[7] }); E(o, l, { kind: "straight", startArrow: "diamond", endArrow: "none", text: T[8] }); E(l, p, { kind: "straight", endArrow: "arrow" });
            E(o, pay, { kind: "straight", startArrow: "hollowDiamond", endArrow: "none" }); E(c1, pay, { endArrow: "hollowTriangle" }); E(c2, pay, { endArrow: "hollowTriangle" });
            return d;
        } },
    umlUseCase: { texts: ["Online shop", "Customer", "Manager", "Browse the catalogue", "Place an order", "Pay", "Manage the goods", "View reports", "«include»"],
        build(T) {
            const { d, N, E } = builder(T), uc = (x, y, i) => N("ellipse", x, y, i, { w: 190, h: 60, fill: "#eff6ff" }), link = (a, b) => E(a, b, { kind: "straight", endArrow: "none" });
            N("frame", 180, 40, 0, { w: 330, h: 440 });
            const cu = N("umlActor", 60, 150, 1), m = N("umlActor", 590, 300, 2), u = [uc(250, 90, 3), uc(250, 170, 4), uc(250, 250, 5), uc(250, 330, 6), uc(250, 410, 7)];
            link(cu, u[0]); link(cu, u[1]); link(cu, u[2]); link(m, u[3]); link(m, u[4]); E(u[1], u[2], { kind: "straight", dash: "dashed", endArrow: "arrow", text: T[8] });
            return d;
        } },
    er: { texts: ["Customer", "Order", "Product", "places", "contains", "id", "name", "number", "date", "title", "price", "quantity"],
        build(T) {
            const { d, N, E } = builder(T), at = (x, y, i, key) => N(key ? "erKey" : "ellipse", x, y, i, { w: 100, h: 46 }), link = (a, b, p) => E(a, b, Object.assign({ kind: "straight", endArrow: "none" }, p));
            const c = N("rect", 60, 190, 0, { fill: "#dbeafe" }), r1 = N("diamond", 250, 180, 3, { fill: "#fef9c3" }), o = N("rect", 440, 190, 1, { fill: "#dbeafe" }), r2n = N("diamond", 630, 180, 4, { fill: "#fef9c3" }), p = N("rect", 820, 190, 2, { fill: "#dbeafe" });
            link(c, r1, { startArrow: "onlyOne" }); link(r1, o, { endArrow: "zeroMany" }); link(o, r2n, { startArrow: "oneMany" }); link(r2n, p, { endArrow: "oneMany" });
            link(at(20, 70, 5, true), c); link(at(140, 70, 6), c); link(at(400, 70, 7, true), o); link(at(520, 70, 8), o); link(at(780, 70, 5, true), p); link(at(900, 70, 9), p); link(at(880, 320, 10), p); link(at(650, 320, 11), r2n);
            return d;
        } },
    bpmn: { texts: ["Shop", "Customer service", "Warehouse", "Order received", "Check the order", "Goods in stock?", "Pick the goods", "Order from the supplier", "Send the goods", "Order completed", "Order", "Yes", "No"],
        build(T) {
            const { d, N, E } = builder(T);
            N("pool", 40, 40, 0, { w: 880, h: 340 }); N("pool", 68, 40, 1, { w: 852, h: 170 }); N("pool", 68, 210, 2, { w: 852, h: 170 });
            const s = N("bpmnStart", 130, 96, 3), t1 = N("bpmnTask", 220, 80, 4), g = N("bpmnGateX", 420, 90, 5), t2 = N("bpmnTask", 390, 255, 6), t3 = N("bpmnTask", 570, 80, 7), t4 = N("bpmnTask", 590, 255, 8),
                e = N("bpmnEnd", 800, 271, 9), dd = N("bpmnData", 250, 240, 10);
            E(s, t1); E(t1, g); E(g, t2, { text: T[11] }); E(g, t3, { text: T[12] }); E(t3, t4); E(t2, t4); E(t4, e); E(t1, dd, { dash: "dotted", endArrow: "arrow" });
            return d;
        } },
    network: { texts: ["Internet", "Firewall", "Router", "Switch", "Server", "Database", "Printer", "PC", "Laptop", "Phone", "Wi-Fi"],
        build(T) {
            const { d, N, E } = builder(T), link = (a, b, p) => E(a, b, Object.assign({ kind: "straight", endArrow: "none" }, p));
            const i = N("netCloud", 40, 50, 0), f = N("netFirewall", 230, 56, 1), r = N("netRouter", 390, 62, 2), s = N("netSwitch", 386, 220, 3), sv = N("netServer", 200, 198, 4), db = N("netDb", 190, 374, 5),
                pr = N("netPrinter", 560, 208, 6), pc = N("netPc", 330, 380, 7), pc2 = N("netPc", 460, 380, 7), lp = N("netLaptop", 600, 60, 8), ph = N("netPhone", 740, 54, 9);
            link(i, f); link(f, r); link(r, s); link(s, sv); link(s, db); link(s, pr); link(s, pc); link(s, pc2); link(r, lp, { dash: "dashed", text: T[10] }); link(lp, ph, { dash: "dashed" });
            return d;
        } },
    venn: { texts: ["Wanted", "Feasible", "Profitable", "Our product"],
        build(T) {
            const { d, N } = builder(T), c = (x, y, i, fill) => N("circle", x, y, i, { w: 240, h: 240, fill: fill, opacity: 0.45, fontSize: 16, bold: true });
            c(60, 40, null, "#60a5fa"); c(200, 40, null, "#f87171"); c(130, 160, null, "#4ade80");
            N("text", 90, 100, 0, { w: 110, bold: true }); N("text", 300, 100, 1, { w: 110, bold: true }); N("text", 195, 320, 2, { w: 110, bold: true }); N("text", 195, 165, 3, { w: 110, fontSize: 12 });
            return d;
        } }
};
/* electrical templates: wires attach to pins given by number (see the pins of each symbol above) */
function wire(d, a, ap, b, bp, p) { return addEdge(d, a.id, b.id, Object.assign({ fromPin: ap, toPin: bp, endArrow: "none" }, p)); }
Object.assign(TEMPLATES, {
    circuitLed: { texts: ["9 V", "S1", "R1 470 Ω", "LED1"],
        build(T) {
            const { d, N } = builder(T);
            const bat = N("elBattery", 60, 120, 0, { rot: 90, w: 40, h: 60 }), sw = N("elSwitch", 140, 60, 1), r = N("elResistor", 280, 70, 2), led = N("elLed", 400, 120, 3, { rot: 90, w: 40, h: 60 });
            wire(d, bat, 0, sw, 0); wire(d, sw, 1, r, 0); wire(d, r, 1, led, 0); wire(d, led, 1, bat, 1);
            return d;
        } },
    transistorSwitch: { texts: ["+12 V", "Lamp", "Q1", "R1 1 kΩ", "In", ""],
        build(T) {
            const { d, N } = builder(T);
            const vcc = N("elVcc", 300, 20, 0), lamp = N("elLamp", 300, 80, 1, { rot: 90, w: 40, h: 60 }), q = N("elNpn", 280, 170, 2), gnd = N("elGround", 300, 280, 5),
                r = N("elResistor", 160, 190, 3), inp = N("elTerminal", 95, 195, 4);
            wire(d, vcc, 0, lamp, 0); wire(d, lamp, 1, q, 1); wire(d, q, 2, gnd, 0); wire(d, r, 1, q, 0); wire(d, inp, 1, r, 0);
            return d;
        } },
    halfAdder: { texts: ["A", "B", "S (sum)", "C (carry)", "XOR", "AND"],
        build(T) {
            const { d, N } = builder(T);
            const a = N("elTerminal", 55, 55, 0), b = N("elTerminal", 55, 95, 1), x = N("lgXor", 200, 40, 4), g = N("lgAnd", 200, 160, 5),
                j1 = N("elJunction", 115, 55, null), j2 = N("elJunction", 145, 95, null), s = N("elTerminal", 345, 65, 2), c = N("elTerminal", 345, 185, 3);
            wire(d, a, 1, j1, 3); wire(d, j1, 1, x, 0); wire(d, j1, 2, g, 0); wire(d, b, 1, j2, 3); wire(d, j2, 1, x, 1); wire(d, j2, 2, g, 1);
            wire(d, x, 2, s, 3); wire(d, g, 2, c, 3);
            return d;
        } }
});
function template(name, texts) {
    const T = TEMPLATES[name]; if (!T) throw new Error("diagram-editor: unknown template " + name);
    const labels = T.texts.map((t, i) => (texts && texts[i] ? String(texts[i]) : t));
    return normalize(T.build(labels));
}

const DiagramEditor = {
    APP, SHAPES, SHAPE_SETS, LINE_KINDS, ARROWS, DASHES, SIDES, ALIGNS, FORMATS, TEMPLATES, NODE_DEFAULTS, EDGE_DEFAULTS, PAGE_DEFAULTS, MIN_SIZE, IMAGE_LIMIT, BAND,
    createDiagram, normalize, clone, find, findNode, findEdge, snap, addNode, addEdge, remove, duplicate, extract, insert,
    group, ungroup, withGroups, contents, withContents, rotate,
    anchor, route, nodeAt, edgeAt, itemsInRect, bounds, move, align, distribute, order, layoutTree,
    wrapText, textBox, visualBox, cssFont, primitives, markup, exportBox, pageImageMarkup, sheetPlan, toSVG, toCanvas, toBlob, drawPrimitives, loadFonts, loadImages, setTheme, colorsOf,
    createProject, normalizeProject, serialize, parse, template, pins, nearestPin, scalePath, labelPlace, DOTS, moveSegment, addBend, removeBend, resetBends, junctions, wirePoint, orthoThrough, splitWire, labelText, edgeEnds, distToSegment, setCornerJoins, setRefText, setProjectHook, registerShape, electricShape, setDecorations, decorationBox,
    textFontData, listNamedColors, namedColorTexts, findNamedColor
};
export {
    APP, SHAPES, SHAPE_SETS, LINE_KINDS, ARROWS, DASHES, SIDES, ALIGNS, FORMATS, TEMPLATES, NODE_DEFAULTS, EDGE_DEFAULTS, PAGE_DEFAULTS, MIN_SIZE, IMAGE_LIMIT, BAND,
    createDiagram, normalize, clone, find, findNode, findEdge, snap, addNode, addEdge, remove, duplicate, extract, insert,
    group, ungroup, withGroups, contents, withContents, rotate,
    anchor, route, nodeAt, edgeAt, itemsInRect, bounds, move, align, distribute, order, layoutTree,
    wrapText, textBox, visualBox, cssFont, primitives, markup, exportBox, pageImageMarkup, sheetPlan, toSVG, toCanvas, toBlob, drawPrimitives, loadFonts, loadImages, setTheme, colorsOf,
    createProject, normalizeProject, serialize, parse, template, pins, nearestPin, scalePath, labelPlace, DOTS, moveSegment, addBend, removeBend, resetBends, junctions, wirePoint, orthoThrough, splitWire, labelText, edgeEnds, distToSegment, setCornerJoins, setRefText, setProjectHook, registerShape, electricShape, setDecorations, decorationBox,
    textFontData, listNamedColors, namedColorTexts, findNamedColor
};
export default DiagramEditor;
