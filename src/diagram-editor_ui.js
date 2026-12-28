/*!
 * diagram-editor_ui — the Diagram-Editor PAGE: binds the markup of diagram-editor.html
 * to diagram-editor.js (the drawing area with selection, moving, resizing, connecting,
 * text editing in place, zoom and pan; the panel with shapes, starting diagrams, style,
 * the site's text + font block, arranging and page settings; symbol sets, pictures,
 * groups, frames and pools, pages of a project; undo / redo, journal, export to
 * PNG / JPEG / WebP / GIF / TIFF / BMP / SVG / PDF, printing, project import / export,
 * interface language).
 *
 *   init({ lang, base, lib, app, sets, templates, schematic }) -> Promise<{ getWork, restoreWork, ... }>
 *     texts, intro, help, journal, autosave and the footer come from App-Kit (base: the app's folder for locales/);
 *     the undo, the project file and the shortcuts stay this page's own
 *
 * The diagram (DiagramEditor's plain object) is the single source of truth: every
 * action changes it and calls render(), which rebuilds the picture from
 * DiagramEditor.markup() and draws the selection on top. Settings are form fields
 * with data-key="<property>" (the selected items) or data-page="<property>" (the page).
 * Colors are the site's color picker; fonts come from font-forge.
 *
 * License: MIT.
 */
import { createApp } from "@openlibsdev/app-kit";
import { autoEnhance } from "@openlibsdev/app-kit/shared/color-picker.js";
import { mountSaveBlock, mountBackground, openImageFile, saveFile } from "@openlibsdev/image-forge/ui";
import { mountTextFont } from "@openlibsdev/app-kit/shared/text-font.js";
import DiagramEditor from "./diagram-editor.js";

const $ = (id) => document.getElementById(id);
/* The library the page works with, and what it offers: set by init() (the schematic editor passes its own library,
   symbol sets and templates; the diagram editor uses the defaults). */
let D = DiagramEditor, APP = DiagramEditor.APP, SETS = null, TEMPLATE_NAMES = null, SCHEMATIC = false, EXT = {}, API = null;
function ext(name, a, b) { if (EXT[name]) { try { EXT[name](API, a, b); } catch (e) { console.error(e); } } }
const SVGNS = "http://www.w3.org/2000/svg";
const HANDLES = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
const NODE_KEYS = ["fill", "opacity", "stroke", "strokeWidth", "dash"], EDGE_KEYS = ["kind", "startArrow", "endArrow", "stroke", "strokeWidth", "dash", "dots"];

let I18N = {}, app = null;   // App-Kit: texts (I18N = app.texts()), intro, help, journal, autosave, footer
let project = DiagramEditor.createProject(), doc = project.pages[0].diagram, sel = [], tool = "select", connectFrom = null, shapeSet = "basic";
/* the diagram being edited is always the current page of the project */
function setDoc(d) { doc = d; project.pages[project.current].diagram = d; }
let view = { x: -40, y: -40, zoom: 1 }, drag = null, editing = null, clipboard = null, pasteShift = 0, spaceDown = false;
let wiring = null, lastPoint = { x: 0, y: 0 }, pressed = null;                         // pressed: a node a page's extension took the press of (a switch in a live schematic)                                          // the Wire tool's wire being drawn; where the pointer was last
let history = [], historyIndex = -1, snapTimer = null, block = null;

function injectOwnCss() {
    if (document.querySelector('link[href$="diagram-editor.css"]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = new URL("./diagram-editor.css", import.meta.url).href;
    document.head.appendChild(link);
}
function t(key, params) {
    let s = (I18N && I18N[key] != null) ? I18N[key] : key;
    if (params) for (const k in params) s = String(s).split("{" + k + "}").join(params[k]);
    return s;
}
function errText(e) { return e && e.code && I18N["err." + e.code] ? t("err." + e.code) : (e && e.message ? e.message.replace(/^diagram-editor: /, "") : String(e)); }
const r2 = (n) => Math.round(n * 100) / 100;
function svgEl(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

/* ----- journal and status ----- */
/* the journal window is shared by every module: src/app-kit/app-kit.js (createJournal) (filter, copy, clear, 29 languages) */
function log(type, msg) { if (app) app.log(type, msg); }
function status(kind, msg) {   // the look of each kind: the template's data-ol-states
    const el = $("deStatus");
    if (app) app.state(el, msg ? kind : "off");
    el.textContent = msg || "";
}

/* ----- history ----- */
function changed() { if (app) app.touch(); }
function snapshot(silent) {
    clearTimeout(snapTimer);
    const s = JSON.stringify(project);
    if (history[historyIndex] === s) return;
    history = history.slice(0, historyIndex + 1); history.push(s);
    if (history.length > 50) history.shift();
    historyIndex = history.length - 1;
    updateButtons(); ext("changed");
    if (!silent) changed();
}
function scheduleSnapshot() { clearTimeout(snapTimer); snapTimer = setTimeout(function () { snapshot(); }, 500); }
function restore(json) {
    project = D.normalizeProject(JSON.parse(json)); doc = project.pages[project.current].diagram;
    sel = sel.filter(function (id) { return D.find(doc, id); });
    connectFrom = null; stopEditing(false);
    renderPages(); ext("changed"); syncPanel(); render(); changed();
}
function undo() { if (historyIndex <= 0) return; clearTimeout(snapTimer); historyIndex--; restore(history[historyIndex]); updateButtons(); log("action", t("logUndo")); }
function redo() { if (historyIndex >= history.length - 1) return; clearTimeout(snapTimer); historyIndex++; restore(history[historyIndex]); updateButtons(); log("action", t("logRedo")); }
/* a finished change of the diagram: redraw, remember, report */
function commit(msg) { syncPanel(); render(); snapshot(); if (msg) log("action", msg); D.loadFonts(doc); }

/* ----- the drawing area ----- */
function stageSize() { const r = $("stage").getBoundingClientRect(); return { w: Math.max(50, r.width), h: Math.max(50, r.height), left: r.left, top: r.top }; }
function toDiagram(e) { const s = stageSize(); return { x: view.x + (e.clientX - s.left) / view.zoom, y: view.y + (e.clientY - s.top) / view.zoom }; }
function selNodes() { return doc.nodes.filter(function (n) { return sel.indexOf(n.id) >= 0; }); }
function selEdges() { return doc.edges.filter(function (e) { return sel.indexOf(e.id) >= 0; }); }
function render() {
    const s = stageSize(), z = view.zoom, vw = s.w / z, vh = s.h / z, stage = $("stage"), g = doc.page.gridSize;
    stage.setAttribute("viewBox", view.x + " " + view.y + " " + vw + " " + vh);
    const bg = $("stageBg"), grid = $("stageGrid");
    [bg, grid].forEach(function (r) { r.setAttribute("x", view.x); r.setAttribute("y", view.y); r.setAttribute("width", vw); r.setAttribute("height", vh); });
    bg.setAttribute("fill", doc.page.transparent ? "none" : doc.page.background);
    const pic = $("stageImg");                                                       // the page's picture, over the area that is saved
    if (pic) pic.innerHTML = doc.page.image ? D.pageImageMarkup(doc, D.exportBox(doc), "deStageTile") : "";
    grid.setAttribute("visibility", doc.page.grid && g * z >= 4 ? "visible" : "hidden");
    const pat = $("deGrid"); pat.setAttribute("width", g * 5); pat.setAttribute("height", g * 5);
    pat.innerHTML = "";
    for (let i = 0; i < 5; i++) {
        pat.appendChild(svgEl("path", { d: "M" + i * g + " 0V" + g * 5 + "M0 " + i * g + "H" + g * 5, class: i ? "de-grid-line" : "de-grid-line de-grid-major", "stroke-width": 1 / z }));
    }
    $("content").innerHTML = D.markup(doc, { skipText: editing ? editing.id : null });
    drawOverlay();
    $("emptyHint").classList.toggle("d-none", doc.nodes.length + doc.edges.length > 0);
    $("zoomLabel").textContent = Math.round(z * 100) + "%";
    $("stageInfo").textContent = t("info.count", { nodes: doc.nodes.length, edges: doc.edges.length }) + (sel.length ? " · " + t("info.selected", { n: sel.length }) : "");
    if (editing) placeEditor();
}
function drawOverlay() {
    const o = $("overlay"), z = view.zoom, u = 1 / z; o.innerHTML = "";
    const nodes = selNodes(), edges = selEdges();
    nodes.forEach(function (n) { o.appendChild(svgEl("rect", { x: n.x - 3 * u, y: n.y - 3 * u, width: n.w + 6 * u, height: n.h + 6 * u, class: "de-sel", "stroke-width": 1.5 * u, "stroke-dasharray": 4 * u + " " + 3 * u })); });
    edges.forEach(function (e) {
        const r = D.route(doc, e); if (!r) return;
        o.appendChild(svgEl("path", { d: r.d, class: "de-sel-edge", "stroke-width": e.strokeWidth + 8 * u }));
        [["from", r.start], ["to", r.end]].forEach(function (p) { o.appendChild(svgEl("circle", { cx: p[1].x, cy: p[1].y, r: 6 * u, class: "de-handle de-end", "stroke-width": 1.5 * u, "data-h": "end-" + p[0], "data-id": e.id })); });
        if (edges.length !== 1 || nodes.length) return;
        // bends: a square on each one (drag it; double-click removes it) and a small dash on each segment (drag it)
        if (e.kind === "elbow") {
            for (let k = 0; k < r.points.length - 1; k++) {
                const a = r.points[k], b = r.points[k + 1], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 14 * u) continue;
                const horiz = Math.abs(a.y - b.y) < 0.01, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                o.appendChild(svgEl("rect", { x: mx - (horiz ? 7 : 3) * u, y: my - (horiz ? 3 : 7) * u, width: (horiz ? 14 : 6) * u, height: (horiz ? 6 : 14) * u, rx: 2 * u, class: "de-handle de-seg " + (horiz ? "de-seg-h" : "de-seg-v"),
                    "stroke-width": 1.5 * u, "data-h": "seg-" + k, "data-id": e.id, "data-x": mx, "data-y": my }));
            }
        } else {
            const ctl = [r.start].concat(e.points, [r.end]);
            for (let k = 0; k < ctl.length - 1; k++) {
                const mx = (ctl[k].x + ctl[k + 1].x) / 2, my = (ctl[k].y + ctl[k + 1].y) / 2;
                o.appendChild(svgEl("circle", { cx: mx, cy: my, r: 4 * u, class: "de-handle de-mid", "stroke-width": 1.5 * u, "data-h": "mid-" + k, "data-id": e.id, "data-x": r2(mx), "data-y": r2(my) }));
            }
        }
        e.points.forEach(function (q, i) { o.appendChild(svgEl("rect", { x: q.x - 5 * u, y: q.y - 5 * u, width: 10 * u, height: 10 * u, class: "de-handle de-bend", "stroke-width": 1.5 * u, "data-h": "bend-" + i, "data-id": e.id })); });
    });
    if (nodes.length === 1 && !edges.length && sel.length === 1) {
        const n = nodes[0];
        Object.keys(HANDLES).forEach(function (k) {
            const p = HANDLES[k];
            o.appendChild(svgEl("rect", { x: n.x + n.w * p[0] - 4.5 * u, y: n.y + n.h * p[1] - 4.5 * u, width: 9 * u, height: 9 * u, class: "de-handle de-h-" + k, "stroke-width": 1.5 * u, "data-h": k }));
        });
        const ports = D.SHAPES[n.type].pins
            ? D.pins(n).map(function (p, i) { return { x: p.x, y: p.y, side: p.side, h: "pin-" + i }; })            // electrical symbols: one point per pin
            : ["top", "right", "bottom", "left"].map(function (side) { const a = D.anchor(n, side); return { x: a.x, y: a.y, side: side, h: "port-" + side }; });
        ports.forEach(function (q) {
            const off = 16 * u, nx = q.side === "left" ? -1 : q.side === "right" ? 1 : 0, ny = q.side === "top" ? -1 : q.side === "bottom" ? 1 : 0;
            if (q.h.indexOf("pin-") === 0) o.appendChild(svgEl("path", { d: "M" + q.x + " " + q.y + "L" + (q.x + nx * off) + " " + (q.y + ny * off), class: "de-rubber", "stroke-width": u }));
            o.appendChild(svgEl("circle", { cx: q.x + nx * off, cy: q.y + ny * off, r: 5.5 * u, class: "de-port", "stroke-width": 1.5 * u, "data-h": q.h }));
        });
    }
    if (connectFrom) { const n = D.findNode(doc, connectFrom); if (n) o.appendChild(svgEl("rect", { x: n.x - 5 * u, y: n.y - 5 * u, width: n.w + 10 * u, height: n.h + 10 * u, class: "de-target", "stroke-width": 2.5 * u })); }
    if (drag && drag.target) { const n = D.findNode(doc, drag.target); if (n) o.appendChild(svgEl("rect", { x: n.x - 5 * u, y: n.y - 5 * u, width: n.w + 10 * u, height: n.h + 10 * u, class: "de-target", "stroke-width": 2.5 * u })); }
    if (drag && drag.kind === "port" && drag.to) o.appendChild(svgEl("path", { d: "M" + drag.from.x + " " + drag.from.y + "L" + drag.to.x + " " + drag.to.y, class: "de-rubber", "stroke-width": 2 * u, "stroke-dasharray": 5 * u + " " + 4 * u }));
    if (drag && drag.kind === "marquee" && drag.box) o.appendChild(svgEl("rect", { x: drag.box.x, y: drag.box.y, width: drag.box.w, height: drag.box.h, class: "de-marquee", "stroke-width": u }));
    if (wiring) {                                                                       // the wire being drawn: what is fixed, then the corner to the pointer
        const h = wiring.hover || { p: wiring.last }, pts = wirePath(h.p);
        o.appendChild(svgEl("path", { d: "M" + pts.map(function (q) { return q.x + " " + q.y; }).join("L"), class: "de-rubber de-wiring", "stroke-width": 2 * u }));
        if (h.node || h.wire) o.appendChild(svgEl("circle", { cx: h.p.x, cy: h.p.y, r: 6 * u, class: "de-port", "stroke-width": 1.5 * u }));
    }
    if (!drag || drag.kind === "marquee" || drag.kind === "pan") ext("overlay", o, u);   // (a page's live layer may keep animating what it put here)
}
function setZoom(z, cx, cy) {
    const s = stageSize(); z = Math.max(0.2, Math.min(4, z));
    if (cx == null) { cx = view.x + s.w / view.zoom / 2; cy = view.y + s.h / view.zoom / 2; }
    const fx = (cx - view.x) * view.zoom, fy = (cy - view.y) * view.zoom;       // keep this point where it is on screen
    view.zoom = z; view.x = cx - fx / z; view.y = cy - fy / z;
    render();
}
function fitView() {
    let b = D.bounds(doc); const s = stageSize(), sb = D.decorationBox ? D.decorationBox(doc) : null;
    if (sb) b = b ? { x: Math.min(b.x, sb.x), y: Math.min(b.y, sb.y), w: Math.max(b.x + b.w, sb.x + sb.w) - Math.min(b.x, sb.x), h: Math.max(b.y + b.h, sb.y + sb.h) - Math.min(b.y, sb.y) } : sb;   // the sheet is in view
    if (!b) { view = { x: -40, y: -40, zoom: 1 }; render(); return; }
    const z = Math.max(0.2, Math.min(2, Math.min(s.w / (b.w + 80), s.h / (b.h + 80))));
    view = { zoom: z, x: b.x + b.w / 2 - s.w / z / 2, y: b.y + b.h / 2 - s.h / z / 2 };
    render();
}
/* Moves the view so that a point is in the middle (the zoom stays). */
function centerOn(x, y) { const s = stageSize(); view.x = x - s.w / view.zoom / 2; view.y = y - s.h / view.zoom / 2; render(); }
function viewCenter() { const s = stageSize(); return { x: view.x + s.w / view.zoom / 2, y: view.y + s.h / view.zoom / 2 }; }
function setTool(name) {
    tool = name; connectFrom = null; wiring = null;
    document.querySelectorAll("[data-tool]").forEach(function (b) { b.classList.toggle("active", b.dataset.tool === tool); b.setAttribute("aria-pressed", b.dataset.tool === tool ? "true" : "false"); });
    $("stage").dataset.tool = tool;
    if (tool === "connect") status("info", t("hint.connect")); else if (tool === "wire") status("info", t("hint.wire")); else status("", "");
    render();
}
function select(ids) { sel = D.withGroups(doc, ids); syncPanel(); render(); }

/* ----- pointer: select, move, resize, connect, marquee, pan ----- */
function onPointerDown(e) {
    if (e.button === 2) return;
    if (editing) stopEditing(true);
    const stage = $("stage"), p = toDiagram(e), hd = e.target && e.target.getAttribute && e.target.getAttribute("data-h");
    stage.focus({ preventScroll: true });
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    const base = { sx: e.clientX, sy: e.clientY, p0: p, moved: false, before: JSON.stringify(doc) };
    if (tool === "pan" || e.button === 1 || spaceDown) { drag = Object.assign(base, { kind: "pan", vx: view.x, vy: view.y }); return; }
    if (tool === "wire") { wireClick(p); return; }
    if (hd && hd.indexOf("port-") === 0) { const n = selNodes()[0], side = hd.slice(5); drag = Object.assign(base, { kind: "port", node: n.id, side: side, pin: -1, from: D.anchor(n, side), to: null }); return; }
    if (hd && hd.indexOf("pin-") === 0) { const n = selNodes()[0], i = +hd.slice(4), q = D.pins(n)[i]; drag = Object.assign(base, { kind: "port", node: n.id, side: "auto", pin: i, from: { x: q.x, y: q.y }, to: null }); return; }
    if (hd && hd.indexOf("bend-") === 0) { drag = Object.assign(base, { kind: "bend", edge: e.target.getAttribute("data-id"), index: +hd.slice(5) }); return; }
    if (hd && hd.indexOf("seg-") === 0) { const ed = D.findEdge(doc, e.target.getAttribute("data-id")); drag = Object.assign(base, { kind: "seg", edge: ed.id, k: +hd.slice(4), points0: ed.points.map(function (q) { return { x: q.x, y: q.y }; }), at0: { x: +e.target.getAttribute("data-x"), y: +e.target.getAttribute("data-y") } }); return; }
    if (hd && hd.indexOf("mid-") === 0) {
        const ed = D.findEdge(doc, e.target.getAttribute("data-id")), i = +hd.slice(4);
        ed.points.splice(i, 0, { x: +e.target.getAttribute("data-x"), y: +e.target.getAttribute("data-y") });
        drag = Object.assign(base, { kind: "bend", edge: ed.id, index: i, inserted: true }); return;
    }
    if (hd && hd.indexOf("end-") === 0) { drag = Object.assign(base, { kind: "end", edge: e.target.getAttribute("data-id"), which: hd.slice(4) }); return; }
    if (hd && HANDLES[hd]) { const n = selNodes()[0]; drag = Object.assign(base, { kind: "resize", node: n.id, handle: hd, box: { x: n.x, y: n.y, w: n.w, h: n.h } }); return; }
    const tol = 6 / view.zoom, node = D.nodeAt(doc, p.x, p.y), edge = node ? null : D.edgeAt(doc, p.x, p.y, tol), hit = node || edge;
    if (node && tool === "select" && !e.shiftKey && EXT.press && EXT.press(API, node, "down")) { pressed = node; return; }
    if (tool === "connect") {
        if (!node) { connectFrom = null; render(); return; }
        if (!connectFrom) { connectFrom = node.id; render(); return; }
        if (connectFrom !== node.id) { const ed = D.addEdge(doc, connectFrom, node.id, wireProps(D.findNode(doc, connectFrom), node)); connectFrom = null; sel = [ed.id]; commit(t("logConnected")); }
        return;
    }
    if (hit) {
        if (e.shiftKey) {
            const mates = D.withGroups(doc, [hit.id]);
            if (sel.indexOf(hit.id) >= 0) sel = sel.filter(function (id) { return mates.indexOf(id) < 0; }); else sel = sel.concat(mates);
            select(sel); return;
        }
        if (sel.indexOf(hit.id) < 0) select([hit.id]);
        const start = {}, moving = D.withContents(doc, sel);                 // what lies in a selected frame or pool goes with it
        doc.nodes.forEach(function (n) { if (moving.indexOf(n.id) >= 0) start[n.id] = { x: n.x, y: n.y }; });
        selEdges().forEach(function (ed) { start[ed.id] = { from: ed.from, to: ed.to }; });
        doc.edges.forEach(function (ed) {                                     // bends go along when the edge or both its ends move
            if (!ed.points.length) return;
            const goes = function (v) { return typeof v === "string" ? !!start[v] : sel.indexOf(ed.id) >= 0; };
            if (sel.indexOf(ed.id) >= 0 || (goes(ed.from) && goes(ed.to))) (start[ed.id] || (start[ed.id] = {})).points = ed.points.map(function (q) { return { x: q.x, y: q.y }; });
        });
        drag = Object.assign(base, { kind: "move", start: start, ref: selNodes()[0] || null });
        return;
    }
    if (!e.shiftKey && sel.length) select([]);
    drag = Object.assign(base, { kind: "marquee", box: null, add: e.shiftKey ? sel.slice() : [] });
}
function onPointerMove(e) {
    lastPoint = toDiagram(e);
    if (tool === "wire" && wiring && !drag) { wiring.hover = wireTarget(lastPoint); drawOverlay(); return; }
    if (!drag) { if (EXT.hover && EXT.hover(API, lastPoint)) drawOverlay(); return; }    // a page may show something where the pointer is (the schematic editor: a meter)
    const p = toDiagram(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    if (drag.kind === "pan") { view.x = drag.vx - (e.clientX - drag.sx) / view.zoom; view.y = drag.vy - (e.clientY - drag.sy) / view.zoom; render(); return; }
    if (drag.kind === "move") {
        let mx = dx, my = dy;
        if (drag.ref) { const s = drag.start[drag.ref.id]; mx = D.snap(doc, s.x + dx) - s.x; my = D.snap(doc, s.y + dy) - s.y; }
        doc.nodes.forEach(function (n) { const s = drag.start[n.id]; if (s) { n.x = s.x + mx; n.y = s.y + my; } });
        doc.edges.forEach(function (ed) {
            const s = drag.start[ed.id]; if (!s) return;
            ["from", "to"].forEach(function (k) { if (s[k] && typeof s[k] === "object") ed[k] = { x: s[k].x + mx, y: s[k].y + my }; });
            if (s.points) ed.points = s.points.map(function (q) { return { x: q.x + mx, y: q.y + my }; });
        });
    } else if (drag.kind === "resize") {
        const n = D.findNode(doc, drag.node), b = drag.box, hp = HANDLES[drag.handle], m = D.MIN_SIZE;
        let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
        if (hp[0] === 0) x1 = Math.min(D.snap(doc, b.x + dx), x2 - m); else if (hp[0] === 1) x2 = Math.max(D.snap(doc, x2 + dx), x1 + m);
        if (hp[1] === 0) y1 = Math.min(D.snap(doc, b.y + dy), y2 - m); else if (hp[1] === 1) y2 = Math.max(D.snap(doc, y2 + dy), y1 + m);
        if (n.type === "image" && hp[0] !== 0.5 && hp[1] !== 0.5) {                // a picture keeps its proportions when a corner is dragged
            const k = b.w / b.h, w = Math.max(m, x2 - x1), hgt = w / k;
            if (hp[0] === 0) x1 = x2 - w; else x2 = x1 + w;
            if (hp[1] === 0) y1 = y2 - hgt; else y2 = y1 + hgt;
        }
        n.x = x1; n.y = y1; n.w = x2 - x1; n.h = y2 - y1;
    } else if (drag.kind === "bend") {
        const ed = D.findEdge(doc, drag.edge); ed.points[drag.index] = { x: D.snap(doc, p.x), y: D.snap(doc, p.y) };
    } else if (drag.kind === "seg") {
        const ed = D.findEdge(doc, drag.edge); ed.points = drag.points0.map(function (q) { return { x: q.x, y: q.y }; });
        D.moveSegment(doc, ed, drag.k, D.snap(doc, drag.at0.x + dx) - drag.at0.x, D.snap(doc, drag.at0.y + dy) - drag.at0.y);
    } else if (drag.kind === "port") {
        const over = D.nodeAt(doc, p.x, p.y); drag.to = p; drag.target = over && over.id !== drag.node ? over.id : null;
    } else if (drag.kind === "end") {
        const ed = D.findEdge(doc, drag.edge), other = drag.which === "from" ? ed.to : ed.from, over = D.nodeAt(doc, p.x, p.y);
        drag.target = over && over.id !== other ? over.id : null;
        const wp = drag.target ? null : D.wirePoint(doc, p.x, p.y, 8 / view.zoom, ed.id);      // over a wire: shown on it now, joined to it with a junction on drop
        drag.onWire = wp;
        ed[drag.which] = drag.target || (wp ? { x: wp.x, y: wp.y } : { x: D.snap(doc, p.x), y: D.snap(doc, p.y) });
        ed[drag.which + "Side"] = "auto";
        const tn = drag.target ? D.findNode(doc, drag.target) : null;
        const on = D.findNode(doc, other), toward = on ? { x: on.x + on.w / 2, y: on.y + on.h / 2 } : other;
        ed[drag.which + "Pin"] = tn ? D.nearestPin(tn, p.x, p.y, toward) : -1;
    } else if (drag.kind === "marquee") {
        drag.box = { x: Math.min(drag.p0.x, p.x), y: Math.min(drag.p0.y, p.y), w: Math.abs(dx), h: Math.abs(dy) };
    }
    render();
}
function onPointerUp(e) {
    if (pressed) { const n = pressed; pressed = null; try { $("stage").releasePointerCapture(e.pointerId); } catch (_) {} if (EXT.press) EXT.press(API, n, "up"); return; }
    if (!drag) return;
    const d = drag, p = toDiagram(e); drag = null;
    try { $("stage").releasePointerCapture(e.pointerId); } catch (_) {}
    if (d.kind === "port" && d.moved) {
        const over = D.nodeAt(doc, p.x, p.y);
        const wp = over && over.id !== d.node ? null : D.wirePoint(doc, p.x, p.y, 8 / view.zoom);
        const jn = wp ? D.splitWire(doc, wp.edge, wp.x, wp.y) : null;                     // dropped on a wire: a junction joins the two
        const end = over && over.id !== d.node ? over.id : (jn ? jn.id : { x: D.snap(doc, p.x), y: D.snap(doc, p.y) });
        const from = D.findNode(doc, d.node), toNode = typeof end === "string" ? (jn || over) : null;
        const ed = D.addEdge(doc, d.node, end, Object.assign({ fromSide: d.side, fromPin: d.pin, toPin: toNode ? D.nearestPin(toNode, p.x, p.y, d.from) : -1 }, wireProps(from, toNode)));
        sel = [ed.id]; commit(t(typeof end === "string" ? "logConnected" : "logLineAdded")); return;
    }
    if (d.kind === "marquee") {
        if (d.box) { const ids = D.itemsInRect(doc, d.box); d.add.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); select(ids); } else render();
        return;
    }
    if (d.kind === "end" && d.moved && d.onWire && !d.target) {                    // an end dropped on a wire: split that wire there and attach the end to the junction
        const ed = D.findEdge(doc, d.edge), jn = D.splitWire(doc, d.onWire.edge, d.onWire.x, d.onWire.y);
        if (ed && jn) { ed[d.which] = jn.id; ed[d.which + "Pin"] = -1; ed[d.which + "Side"] = "auto"; commit(t("logJoined")); return; }
    }
    if (d.kind === "bend" && !d.moved) { if (d.inserted) { D.removeBend(D.findEdge(doc, d.edge), d.index); render(); } return; }
    if (JSON.stringify(doc) !== d.before && d.moved) { commit(t(d.kind === "resize" ? "logResized" : d.kind === "end" ? "logReconnected" : d.kind === "bend" || d.kind === "seg" ? "logBend" : "logMoved")); return; }
    if (d.moved) render();          // a plain click redraws nothing: the handle under the pointer stays the same element, so a double click reaches it
}
/* Double click: on a bend removes it; on a connector adds a bend there (near its label: edits the label);
   on a shape edits its text. */
function onDblClick(e) {
    if (tool === "wire") return;                                                        // the Wire tool ends a wire on the second click of a double click
    const hd = e.target && e.target.getAttribute && e.target.getAttribute("data-h");
    if (hd && hd.indexOf("bend-") === 0) { const ed = D.findEdge(doc, e.target.getAttribute("data-id")); D.removeBend(ed, +hd.slice(5)); commit(t("logBendRemoved")); return; }
    const pp = toDiagram(e), one = selEdges().length === 1 && sel.length === 1 ? selEdges()[0] : null;      // the handles are redrawn between the two clicks: find the bend by position
    if (one) { const i = one.points.findIndex(function (q) { return Math.hypot(q.x - pp.x, q.y - pp.y) <= 7 / view.zoom; }); if (i >= 0) { D.removeBend(one, i); commit(t("logBendRemoved")); return; } }
    const p = pp, node = D.nodeAt(doc, p.x, p.y), edge = node ? null : D.edgeAt(doc, p.x, p.y, 8 / view.zoom);
    if (node) { select([node.id]); startEditing(node.id); return; }
    if (!edge) return;
    const r = D.route(doc, edge);
    if (Math.hypot(r.label.x - p.x, r.label.y - p.y) <= 14 / view.zoom + (edge.text ? edge.fontSize : 0)) { select([edge.id]); startEditing(edge.id); return; }
    D.addBend(doc, edge, p.x, p.y); sel = [edge.id]; commit(t("logBendAdded"));
}
function onWheel(e) {
    if (!e.ctrlKey && !e.metaKey) return;          // plain wheel scrolls the page
    e.preventDefault();
    const p = toDiagram(e); setZoom(view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
}

/* ----- the Wire tool -----
   Click where a wire starts (on a pin, on a wire or anywhere), click for each corner (the wire goes across, then
   down to the point), click on a pin or a wire to end it there; a double click or Esc ends it where it is,
   Backspace takes back the last corner. A wire ending on another wire joins it with a junction. */
function wireTarget(p) {
    const tol = 8 / view.zoom; let best = null, m = tol;
    doc.nodes.forEach(function (n) { if (D.SHAPES[n.type].pins) D.pins(n).forEach(function (q, i) { const dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd <= m) { m = dd; best = { node: n.id, pin: i, p: { x: q.x, y: q.y } }; } }); });
    if (best) return best;
    const wp = D.wirePoint(doc, p.x, p.y, 6 / view.zoom);
    if (wp) return { wire: wp, p: { x: wp.x, y: wp.y } };
    return { p: { x: D.snap(doc, p.x), y: D.snap(doc, p.y) } };
}
/* the corners so far and the way to a point: across first, then up or down */
function wirePath(to) {
    const pts = [wiring.start.p].concat(wiring.pts), last = pts[pts.length - 1];
    if (to.x !== last.x && to.y !== last.y) pts.push({ x: to.x, y: last.y });
    pts.push({ x: to.x, y: to.y });
    return pts;
}
function wireClick(p) {
    const t2 = wireTarget(p);
    if (!wiring) { wiring = { start: t2, pts: [], last: t2.p, hover: t2 }; drawOverlay(); return; }
    if (t2.node || t2.wire) { if (!(t2.node && wiring.start.node === t2.node && wiring.start.pin === t2.pin && !wiring.pts.length)) finishWire(t2); return; }
    if (t2.p.x === wiring.last.x && t2.p.y === wiring.last.y) { finishWire(null); return; }  // the same point again: a double click
    const path = wirePath(t2.p); wiring.pts = path.slice(1); wiring.last = t2.p; drawOverlay();
}
function finishWire(endT) {
    const w = wiring; wiring = null; if (!w) return;
    const end = endT || { p: w.last }, path = (function () { const save = wiring; wiring = w; const r = wirePath(end.p); wiring = save; return r; })();
    const clean = [];                                                                  // no repeated points, no corner in the middle of a straight run
    path.forEach(function (q) { const k = clean.length; if (k && clean[k - 1].x === q.x && clean[k - 1].y === q.y) return; if (k >= 2) { const a = clean[k - 2], b = clean[k - 1]; if ((a.x === b.x && b.x === q.x) || (a.y === b.y && b.y === q.y)) clean.pop(); } clean.push(q); });
    if (clean.length < 2) { drawOverlay(); return; }
    const endRef = function (t3) {
        if (t3.wire) { const jn = D.splitWire(doc, t3.wire.edge, t3.p.x, t3.p.y); return jn ? { id: jn.id, pin: -1 } : { id: { x: t3.p.x, y: t3.p.y }, pin: -1 }; }
        if (t3.node) return { id: t3.node, pin: t3.pin };
        return { id: { x: t3.p.x, y: t3.p.y }, pin: -1 };
    };
    const a = endRef(w.start), b = endRef(end);
    const ed = D.addEdge(doc, a.id, b.id, { kind: "elbow", fromPin: a.pin, toPin: b.pin, startArrow: "none", endArrow: "none", points: clean.slice(1, -1) });
    sel = [ed.id]; commit(t("logWire"));
}

/* A connector touching an electrical or logic symbol is a wire: no arrows. */
function wireProps(a, b) { return (a && D.SHAPES[a.type].electric) || (b && D.SHAPES[b.type].electric) ? { endArrow: "none", startArrow: "none" } : {}; }

/* ----- text editing in place ----- */
function placeEditor() {
    const it = D.find(doc, editing.id), ta = $("inlineText"), z = view.zoom; if (!it) return;
    let b;
    if (it.type) b = D.textBox(it);
    else { const r = D.route(doc, it), w = 180; b = { x: r.label.x - w / 2, y: r.label.y - it.fontSize * 1.6, w: w, h: it.fontSize * 3.2 }; }
    ta.style.left = (b.x - view.x) * z + "px"; ta.style.top = (b.y - view.y) * z + "px";
    ta.style.width = Math.max(60, b.w * z) + "px"; ta.style.height = Math.max(28, b.h * z) + "px";
    const c = D.colorsOf(doc, it);                                                   // the colors it is drawn with ("auto" replaced)
    ta.style.font = D.cssFont(Object.assign({}, it, { fontSize: it.fontSize * z })); ta.style.color = c.textColor; ta.style.backgroundColor = c.under;
    ta.style.textAlign = it.align || "center";
}
/* Text editing in place: a shape's or connector's text; in the schematic editor a component's value. */
function startEditing(id) {
    const it = D.find(doc, id), ta = $("inlineText"); if (!it) return;
    const field = SCHEMATIC && D.isComponent(it) ? "value" : "text";
    editing = { id: id, field: field, before: it[field] };
    ta.value = it[field]; ta.classList.remove("d-none"); render(); ta.focus(); ta.select();
}
function stopEditing(save) {
    if (!editing) return;
    const it = D.find(doc, editing.id), ta = $("inlineText"), before = editing.before, field = editing.field; editing = null;
    ta.classList.add("d-none");
    if (it && save && ta.value !== before) { it[field] = ta.value.slice(0, field === "value" ? 60 : 2000).replace(field === "value" ? /\n/g : /$^/, " "); commit(t(field === "value" ? "logValue" : "logText")); }
    else { if (it) it[field] = before; render(); }
}

/* ----- actions ----- */
function shapeNameOf(type) { return I18N["shape." + type] == null && D.symbolName && D.symbolName(type) ? D.symbolName(type) : t("shape." + type); }   // own components: their name
function shapeName(type) { const k = "shape." + shapeSet + "." + type; return I18N[k] != null ? t(k) : shapeNameOf(type); }
function addShape(type) {
    const c = viewCenter(), sh = D.SHAPES[type], size = sh.size, shift = (doc.nodes.length % 6) * 16;
    const px = D.snap(doc, c.x - size[0] / 2 + shift), py = D.snap(doc, c.y - size[1] / 2 + shift), props = { text: type === "text" || sh.container ? shapeName(type) : "" };
    const n = SCHEMATIC ? D.addComponent(project, doc, type, px, py, props) : D.addNode(doc, type, px, py, props);   // a component gets its reference (R1) and value, a label its name
    sel = [n.id]; commit(t("logAdded", { name: shapeName(type) }));
}
/* A picture file -> a data: URL no larger than the library keeps: raster pictures are scaled down to 1600 px and
   re-encoded (PNG when the file can have transparency, else JPEG); SVG is taken as it is. */
async function pictureData(file) {
    // any image format, through ImageMagick (ImageForge.openImageFile); an SVG stays vector
    let url; try { url = await openImageFile(file); } catch (e) { throw Object.assign(new Error("not a picture"), { code: "notPicture" }); }
    const im = await new Promise(function (res, rej) { const i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { rej(Object.assign(new Error("not a picture"), { code: "notPicture" })); }; i.src = url; });
    const w = im.naturalWidth || 300, hgt = im.naturalHeight || 200;
    if (/svg/.test(file.type) && url.length <= D.IMAGE_LIMIT) return { src: url, w: w, h: hgt };
    const k = Math.min(1, 1600 / Math.max(w, hgt)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hgt * k));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    let out = /jpe?g/.test(file.type) ? c.toDataURL("image/jpeg", 0.9) : c.toDataURL("image/png");
    if (out.length > D.IMAGE_LIMIT) out = c.toDataURL("image/jpeg", 0.8);
    if (out.length > D.IMAGE_LIMIT) throw Object.assign(new Error("the picture is too large"), { code: "pictureLarge" });
    return { src: out, w: c.width, h: c.height };
}
async function addPicture(file) {
    try {
        const pic = await pictureData(file), k = Math.min(1, 360 / Math.max(pic.w, pic.h)), w = Math.round(pic.w * k), hgt = Math.round(pic.h * k), c = viewCenter();
        const n = D.addNode(doc, "image", D.snap(doc, c.x - w / 2), D.snap(doc, c.y - hgt / 2), { src: pic.src, w: w, h: hgt, strokeWidth: 0 });
        sel = [n.id]; status("", ""); commit(t("logPicture", { name: file.name }));
    } catch (e) { status("danger", t("err.picture") + " " + errText(e)); log("error", t("err.picture") + " " + errText(e)); }
}
function removeSelected() { if (!sel.length) return; const n = D.remove(doc, sel).length; sel = []; commit(t("logRemoved", { n: n })); }
function duplicateSelected() { if (!sel.length) return; sel = D.duplicate(doc, D.withContents(doc, sel), 20, 20); if (SCHEMATIC) D.refreshRefs(project, doc, sel); commit(t("logDuplicated")); }
function copySelected() { if (!sel.length) return; clipboard = D.extract(doc, sel); pasteShift = 0; log("action", t("logCopied", { n: clipboard.nodes.length + clipboard.edges.length })); }
function paste() { if (!clipboard || !(clipboard.nodes.length + clipboard.edges.length)) return; pasteShift += 20; sel = D.insert(doc, clipboard, pasteShift, pasteShift); if (SCHEMATIC) D.refreshRefs(project, doc, sel); commit(t("logPasted")); }
function nudge(dx, dy) { if (!sel.length) return; D.move(doc, D.withContents(doc, sel), dx, dy); syncPanel(); render(); scheduleSnapshot(); }
function arrange(act) {
    const p = act.split("-");
    if (p[0] === "align") D.align(doc, sel, p[1]); else if (p[0] === "dist") D.distribute(doc, sel, p[1]); else if (p[0] === "order") D.order(doc, sel, p[1]);
    else if (p[0] === "rotate") { if (!D.rotate(doc, sel, p[1] === "left" ? -1 : 1)) return; }
    else if (act === "autoColors") {                                                   // back to the colors that follow the page and its theme
        const keys = (it) => (it.type ? ["fill", "stroke", "textColor"] : ["stroke", "textColor"]).filter(function (k) { return it[k] !== "auto" && it[k] !== "none"; });
        const items = selNodes().concat(selEdges()).filter(function (it) { return keys(it).length; }); if (!items.length) return;
        items.forEach(function (it) { keys(it).forEach(function (k) { it[k] = "auto"; }); });
        setDoc(D.normalize(doc)); commit(t("btn.autoColors")); return;
    }
    else if (act === "resetBends") { const es = selEdges().filter(function (x) { return x.points.length; }); if (!es.length) return; es.forEach(D.resetBends); commit(t("logBendsReset")); return; }
    else if (act === "group") { if (!D.group(doc, sel)) return; commit(t("logGrouped")); return; }
    else if (act === "ungroup") { if (!D.ungroup(doc, sel)) return; commit(t("logUngrouped")); return; }
    else if (act === "duplicate") return duplicateSelected(); else if (act === "delete") return removeSelected();
    commit(t("logArranged"));
}
function applyTemplate(name) {
    const texts = I18N["tpl." + name + ".texts"];
    setDoc(SCHEMATIC ? D.template(name, Array.isArray(texts) ? texts : null, D.styleOf(project)) : D.template(name, Array.isArray(texts) ? texts : null)); sel = [];
    syncPanel(); fitView(); snapshot(); log("action", t("logTemplate", { name: t("tpl." + name) }));
    D.loadFonts(doc).then(render);
}
function autoLayout(direction) {
    const n = D.layoutTree(doc, { direction: direction });
    if (!n) { status("warning", t("hint.layoutNone")); return; }
    status("", ""); syncPanel(); fitView(); snapshot(); log("action", t("logLayout", { n: n }));
}
function clearAll() { if (!doc.nodes.length && !doc.edges.length) return; setDoc(D.normalize({ page: doc.page })); sel = []; commit(t("logCleared")); }

/* ----- the panel ----- */
function fields() { return document.querySelectorAll("[data-key]"); }
function syncPanel() {
    const nodes = selNodes(), edges = selEdges(), first = nodes[0] || edges[0] || null;
    $("styleHint").classList.toggle("d-none", !!first);
    document.querySelectorAll("[data-for]").forEach(function (el) {
        const f = el.dataset.for; el.classList.toggle("d-none", !first || (f === "node" && !nodes.length) || (f === "edge" && !edges.length));
    });
    fields().forEach(function (el) {
        const k = el.dataset.key, src = (EDGE_KEYS.indexOf(k) >= 0 && NODE_KEYS.indexOf(k) < 0 ? edges[0] : NODE_KEYS.indexOf(k) >= 0 && EDGE_KEYS.indexOf(k) < 0 ? nodes[0] : first);
        if (!src || src[k] == null) return;
        const v = src[k] === "auto" ? D.colorsOf(doc, src)[k] : src[k];                // a color left to the drawing: the one it is drawn with now
        if (el.type === "checkbox") el.checked = !!v; else if (el.value !== String(v)) el.value = v;
    });
    document.querySelectorAll("[data-page]").forEach(function (el) { const v = doc.page[el.dataset.page]; if (el.type === "checkbox") el.checked = !!v; else if (el.value !== String(v)) el.value = v; });
    if (bgBlock) bgBlock.set(pageBackground());
    $("gridSizeOut").textContent = doc.page.gridSize; $("paddingOut").textContent = doc.page.padding;
    $("strokeWidthOut").textContent = first ? first.strokeWidth : "";
    $("opacityOut").textContent = nodes[0] ? Math.round(nodes[0].opacity * 100) + "%" : "";
    if (block) {
        ["text", "family", "size", "bold", "italic"].forEach(function (k) { block.setEnabled(k, !!first); });
        if (first) block.setState({ text: first.text, family: first.family, bold: first.bold, italic: first.italic, size: first.fontSize });
        else block.setState({ text: "" });
    }
    $("textExtra").classList.toggle("d-none", !first);
    ext("sync");
    updateButtons();
}
function updateButtons() {
    $("undoBtn").disabled = historyIndex <= 0; $("redoBtn").disabled = historyIndex >= history.length - 1;
    const n = selNodes().length;
    document.querySelectorAll("[data-act]").forEach(function (b) {
        const a = b.dataset.act;
        b.disabled = a.indexOf("align") === 0 || a === "group" ? n < 2 : a.indexOf("dist") === 0 ? n < 3 : a.indexOf("order") === 0 || a.indexOf("rotate") === 0 ? n < 1
            : a === "ungroup" ? !selNodes().some(function (x) { return x.group; }) : a === "resetBends" ? !selEdges().some(function (x) { return x.points.length; }) : !sel.length;
    });
    const exp = $("exportSelection"); if (exp) { exp.disabled = !sel.length; if (!sel.length) exp.checked = false; }
    const all = $("exportAllPages"); if (all) { all.disabled = project.pages.length < 2; if (all.disabled) all.checked = false; }
}
function applyField(el, final) {
    const k = el.dataset.key, v = el.type === "checkbox" ? el.checked : el.value;
    selNodes().forEach(function (n) { if (NODE_KEYS.indexOf(k) >= 0 || k === "textColor" || k === "align") n[k] = v; });
    selEdges().forEach(function (e) { if (EDGE_KEYS.indexOf(k) >= 0 || k === "textColor") e[k] = v; });
    setDoc(D.normalize(doc));
    if (k === "strokeWidth") $("strokeWidthOut").textContent = v;
    if (k === "opacity") $("opacityOut").textContent = Math.round(v * 100) + "%";
    render(); if (final) snapshot(); else scheduleSnapshot();
}
/* the page's background through the shared "Background" block (mountBackground, image-forge_ui.js): none, a color or a picture
   (page.image, drawn over the page color under the drawing; its own size is kept for "tile") */
let bgBlock = null;
function pageBackground() {
    const im = doc.page.image;
    if (im) return { type: "image", image: { src: im.src, fit: im.fit }, opacity: im.opacity };
    return doc.page.transparent ? { type: "transparent" } : { type: "color", color: doc.page.background };
}
function pictureSize(src) {
    return new Promise(function (ok) { const i = new Image(); i.onload = function () { ok([i.naturalWidth, i.naturalHeight]); }; i.onerror = function () { ok([0, 0]); }; i.src = src; });
}
async function applyBackground(bg, final) {
    if (bg.type === "image") {
        if (!bg.image || !bg.image.src) return;
        const old = doc.page.image, size = old && old.src === bg.image.src ? [old.w, old.h] : await pictureSize(bg.image.src);
        doc.page.image = { src: bg.image.src, fit: bg.image.fit, opacity: bg.opacity == null ? 1 : bg.opacity, w: size[0], h: size[1] };
    } else {
        delete doc.page.image;
        if (bg.type === "transparent") doc.page.transparent = true; else { doc.page.transparent = false; doc.page.background = bg.color; }
    }
    setDoc(D.normalize(doc)); render(); if (final) { snapshot(); log("action", t("lbl.background")); } else scheduleSnapshot();
}
function applyPage(el, final) {
    doc.page[el.dataset.page] = el.type === "checkbox" ? el.checked : el.value;
    setDoc(D.normalize(doc));
    $("gridSizeOut").textContent = doc.page.gridSize; $("paddingOut").textContent = doc.page.padding;
    render(); if (final) snapshot(); else scheduleSnapshot();
}
/* the template's lists: {dashes} {dots} {kinds} {arrows} {aligns} {sets} {templates}, in the current language */
let selectsIn = false;   // filled once: before that, each select holds the template's pattern
function buildSelects() {
    if (!app) return;
    const fill = function (id, name, list, prefix) {
        const s = $(id), v = selectsIn ? s.value : "";
        app.refill(s, { [name]: list.map(function (x) { return { value: x, text: t(prefix + x) }; }) });
        if (v) s.value = v;
    };
    fill("dash", "dashes", Object.keys(D.DASHES), "dash."); fill("dots", "dots", D.DOTS, "dots.");
    fill("kind", "kinds", D.LINE_KINDS, "kind."); fill("startArrow", "arrows", D.ARROWS, "arrow."); fill("endArrow", "arrows", D.ARROWS, "arrow.");
    fill("align", "aligns", D.ALIGNS, "talign.");
    fill("shapeSet", "sets", SETS, "set."); $("shapeSet").value = shapeSet;
    fill("templateSel", "templates", TEMPLATE_NAMES, "tpl.");
    selectsIn = true;
}
function buildShapes() {
    if (!app) return;
    const grid = $("shapeGrid"), find = $("shapeFind"), q = find ? find.value.trim().toLowerCase() : ""; grid.replaceChildren();
    let list = D.SHAPE_SETS[shapeSet];
    if (find) find.placeholder = find.title || "";
    if (q) {                                                                            // the search box (pages that have one): every set of the page, by name and by what the page adds (EXT.find)
        const all = []; SETS.forEach(function (k) { (D.SHAPE_SETS[k] || []).forEach(function (ty) { if (all.indexOf(ty) < 0) all.push(ty); }); });
        list = all.filter(function (ty) { return (shapeNameOf(ty) + " " + shapeName(ty) + " " + (EXT.find ? EXT.find(API, ty) : "")).toLowerCase().indexOf(q) >= 0; });
        if (!list.length) grid.appendChild(app.piece("shape-none"));
    }
    grid.classList.toggle("de-shape-scroll", list.length > 48);
    list.forEach(function (type) {
        const S = D.SHAPES[type], k = Math.min(44 / S.size[0], 30 / S.size[1], 1.4), w = Math.max(8, S.size[0] * k), hh = Math.max(4, S.size[1] * k);
        // the template's piece: the button and its look there; the shape's icon (a drawing) and name put in here
        const col = app.piece("shape-btn"), b = col.querySelector("[data-part=btn]"), svg = col.querySelector("[data-part=icon]");
        b.dataset.shape = type; b.title = shapeName(type) + (EXT.find && EXT.find(API, type) ? " — " + EXT.find(API, type) : "");
        svg.setAttribute("viewBox", (-(48 - w) / 2) + " " + (-(34 - hh) / 2) + " 48 34");
        const add = function (d, fill) { if (d) svg.appendChild(svgEl("path", { d: d, fill: fill, stroke: "currentColor", "stroke-width": 1.5, "stroke-linejoin": "round", "stroke-linecap": "round" })); };
        if (S.plain) { const tx = svgEl("text", { x: w / 2, y: hh / 2, "text-anchor": "middle", "dominant-baseline": "central", "font-size": 20, "font-weight": 700, fill: "currentColor" }); tx.textContent = "T"; svg.appendChild(tx); }
        else {
            add(S.path(w, hh), "none");
            if (S.container) add(S.container === "top" ? "M0 7H" + w : "M7 0V" + hh, "none");
            if (S.solid) add(S.solid(w, hh), "currentColor");
            if (S.extra) add(S.extra(w, hh), "none");
            const gl = S.iconGlyphs || S.glyphs;                                            // a shape may give its icon other letters (own components: their name)
            if (gl) gl(w, hh).filter(function (g) { return g[3] * 1 >= 4 && !/^\d+$/.test(g[0]); }).forEach(function (g) {     // "&", "≥1", "D", "Q" ... (not the pin numbers)
                const tx = svgEl("text", { x: g[1], y: g[2], "text-anchor": g[4], "dominant-baseline": "central", "font-size": Math.max(5, g[3] * 1.1), fill: "currentColor" }); tx.textContent = g[0]; svg.appendChild(tx);
            });
        }
        col.querySelector("[data-part=name]").textContent = shapeName(type);
        grid.appendChild(col);
    });
}

/* ----- pages ----- */
function pageName(i) { return project.pages[i].name || t("page.n", { n: i + 1 }); }
function renderPages() {
    if (!app) return;
    const box = $("pageTabs"); box.replaceChildren();
    project.pages.forEach(function (pg, i) {
        const b = app.state(app.piece("page-tab"), i === project.current ? "on" : "off");   // the template's piece
        b.textContent = pageName(i); b.dataset.tab = String(i); if (i === project.current) b.setAttribute("aria-current", "page");
        box.appendChild(b);
    });
    const nm = $("pageName"); if (document.activeElement !== nm) nm.value = project.pages[project.current].name;
    nm.placeholder = t("page.n", { n: project.current + 1 });
    $("pageDelete").disabled = project.pages.length < 2;
}
function goPage(i) {
    if (i === project.current || !project.pages[i]) return;
    stopEditing(true); project.current = i; doc = project.pages[i].diagram; sel = []; connectFrom = null;
    renderPages(); syncPanel(); fitView(); snapshot(); D.loadFonts(doc).then(render);
}
function addPage() {
    stopEditing(true);
    project.pages.splice(project.current + 1, 0, { name: "", diagram: D.normalize({ page: doc.page }) });
    project.current++; doc = project.pages[project.current].diagram; sel = [];
    renderPages(); syncPanel(); fitView(); snapshot(); log("action", t("logPageAdded", { name: pageName(project.current) }));
}
function deletePage() {
    if (project.pages.length < 2) return;
    const name = pageName(project.current);
    project.pages.splice(project.current, 1); project.current = Math.min(project.current, project.pages.length - 1);
    doc = project.pages[project.current].diagram; sel = [];
    renderPages(); syncPanel(); fitView(); snapshot(); log("action", t("logPageDeleted", { name: name }));
}

/* ----- export, project ----- */
/* Saving the picture: the shared "Processing and saving" block (mountSaveBlock, image-forge_ui.js), mounted
   when the Export window first opens. The diagram is drawn at the size asked for (2x by default); SVG (vector) and PDF
   are the library's own (PDF: this page, or every page with "All pages in one PDF", a framed sheet at its paper size).
   "Only the selected items" and "All pages in one PDF" stay this app's own options; "PDF on A4 sheets" is a button. */
let saveBlock = null, saveNatural = null;
function exportIds() { return $("exportSelection").checked && sel.length ? sel.slice() : null; }
function notEmpty() { if (!doc.nodes.length && !doc.edges.length) { status("warning", t("err.empty")); throw new Error(t("err.empty")); } }
async function blobSize(blob) { const b = await createImageBitmap(blob); const r = { width: b.width, height: b.height }; b.close(); return r; }
async function renderPicture(size) {
    notEmpty();
    const ids = exportIds();
    if (!size) return D.toBlob(doc, "png", { scale: 2, ids: ids });
    const one = await blobSize(await D.toBlob(doc, "png", { scale: 1, ids: ids }));
    // fitted in: the scale that fits; cut to fill or stretched: the one that covers (the block then makes it exactly that size)
    const pick = size.fit === "contain" || size.fit === "inside" ? Math.min : Math.max;
    return D.toBlob(doc, "png", { scale: Math.max(0.1, pick(size.width / one.width, size.height / one.height)), ids: ids });
}
async function ensureSaveBlock() {
    try { if (doc.nodes.length || doc.edges.length) saveNatural = await blobSize(await D.toBlob(doc, "png", { scale: 2, ids: exportIds() })); } catch (_) {}
    if (saveBlock) { saveBlock.refresh(); return saveBlock; }
    saveBlock = await mountSaveBlock($("saveBlock"), {
        render: renderPicture,
        naturalSize: function () { return saveNatural; },
        vector: {
            svg: async function () { notEmpty(); return (await D.toBlob(doc, "svg", { ids: exportIds() })).text(); },
            // size: the one asked for in "Resize" (every page that size), or null: each page the size of its diagram
            pdf: async function (size) {
                notEmpty();
                const all = $("exportAllPages").checked;
                return D.toBlob(doc, "pdf", { scale: 2, ids: all ? null : exportIds(), pages: all ? project.pages.map(function (pg) { return pg.diagram; }) : null, size: size });
            },
            pdfSized: true
        },
        name: function () { return fileStem(); },
        // a transparent page is seen on the theme's surface (the "auto" colors follow it): a JPEG / PDF gets it under
        surface: function () { return D.setTheme().surface; },
        // the page's own background: the block's Background is the same one as in the settings
        background: {
            types: ["transparent", "color", "image"], presets: false,
            get: pageBackground,
            set: function (bg, final) { applyBackground(bg, final); if (bgBlock) bgBlock.set(bg); }
        },
        onSaved: function (r) { status("", ""); log("action", t("logExported", { fmt: r.format.toUpperCase() })); },
        log: function (level, msg) { if (level === "error") { status("danger", msg); log("error", msg); } }
    });
    return saveBlock;
}
async function exportSheets() {
    try {
        notEmpty();
        saveFile(await D.toBlob(doc, "pdfSheets", { scale: 2, ids: exportIds() }), fileStem() + ".pdf");
        status("", ""); log("action", t("logExported", { fmt: "PDF" }));
    } catch (e) { if (doc.nodes.length || doc.edges.length) { status("danger", t("err.export") + " " + errText(e)); log("error", t("err.export") + " " + errText(e)); } }
}
/* the files' name: "diagram", or "schematic" in the schematic editor (which runs on this file) */
function fileStem() { return SCHEMATIC ? "schematic" : "diagram"; }
function exportProject() { saveFile(new Blob([JSON.stringify(D.serialize(project), null, 1)], { type: "application/json" }), fileStem() + "-project.json"); log("action", t("logProjectSaved")); }
/* Prints the current page: the picture is put into the page's print area, which is all a printer sees (diagram-editor.css). */
function printDiagram() {
    if (!doc.nodes.length && !doc.edges.length) { status("warning", t("err.empty")); return; }
    // on paper: a transparent page is the white sheet, the colors left to the drawing dark, whatever the theme on the screen
    D.loadFonts(doc).then(function () { $("printArea").innerHTML = D.toSVG(doc, { surface: "#ffffff" }); window.print(); log("action", t("logPrinted")); });
}
function loadProject(next) {
    project = next; doc = project.pages[project.current].diagram; sel = []; connectFrom = null; stopEditing(false);
    renderPages(); syncPanel(); fitView(); D.loadFonts(doc).then(render);
}
/* A project from the chosen file(s): our JSON; on a page whose library reads other formats (D.readFiles: the schematic
   editor reads KiCad schematics, several sheets or a ZIP of them) those too. */
async function importProject(list) {
    const files = Array.prototype.slice.call(list.length != null ? list : [list]);
    try {
        const next = D.readFiles ? await D.readFiles(files, { unzip: async function (blob) { const JSZip = (await import("jszip")).default, z = await JSZip.loadAsync(blob), out = [];
            for (const name of Object.keys(z.files)) if (!z.files[name].dir) out.push({ name: name, text: await z.files[name].async("string") }); return out; } }) : D.parse(await files[0].text());
        loadProject(next); snapshot(); status("", ""); log("action", t("logImport", { name: files.map(function (f) { return f.name; }).join(", ") }));
    } catch (e) { status("danger", t("err.import") + " " + errText(e)); log("error", t("err.import") + " " + errText(e)); }
}
function getWork() { return { project: project }; }
/* ----- a link that carries the project: #s=<the project as JSON, deflated, base64url> ----- */
async function deflate(bytes, back) {
    const st = new Blob([bytes]).stream().pipeThrough(back ? new DecompressionStream("deflate-raw") : new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(st).arrayBuffer());
}
async function shareLink() {
    const z = await deflate(new TextEncoder().encode(JSON.stringify(D.serialize(project))));
    let bin = ""; for (let i = 0; i < z.length; i++) bin += String.fromCharCode(z[i]);
    return location.origin + location.pathname + "#s=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function openShared(code) {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/")), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    loadProject(D.parse(new TextDecoder().decode(await deflate(b, true)))); history = []; historyIndex = -1; snapshot(true);
}
async function restoreWork(saved) {
    if (!saved || !(saved.project || saved.diagram)) return;
    loadProject(D.normalizeProject(saved.project || saved)); history = []; historyIndex = -1; snapshot(true); log("action", t("logRestored"));
}

/* ----- text + font block ----- */
async function mountText() {
    block = await mountTextFont($("deTextFont"), {
        data: D.textFontData,
        value: { text: "", family: D.NODE_DEFAULTS.family, bold: false, italic: false, size: D.NODE_DEFAULTS.fontSize },
        size: { min: 6, max: 96, step: 1, unit: t("unit.px") },
        hide: ["underline", "letterSpacing", "lineHeight"],
        extra: $("textExtra"),
        onInput: function (st) {
            selNodes().concat(selEdges()).forEach(function (it) { it.text = st.text; it.family = st.family; it.bold = st.bold; it.italic = st.italic; it.fontSize = st.size; });
            setDoc(D.normalize(doc)); render(); scheduleSnapshot();
        },
        onChange: function () { snapshot(); },
        onUpload: function (f, name) { log("action", t("logFontUploaded", { name: name })); }
    });
    const ta = block.root.querySelector(".tf-text");
    if (ta) { ta.rows = 2; ta.placeholder = t("ph.text"); ta.maxLength = 2000; }
}

/* ----- text ----- */
/* the texts this page sets itself after App-Kit has put the data-i18n texts on the page (also after a language change) */
function applyText() {
    if (app) I18N = app.texts();
    document.querySelectorAll("[data-i18n-title]").forEach(function (el) { if (el.textContent.trim()) el.removeAttribute("aria-label"); else el.setAttribute("aria-label", t(el.getAttribute("data-i18n-title"))); });   // a name only for an icon button: visible text names the rest
    const ta = block && block.root.querySelector(".tf-text");
    if (ta) ta.placeholder = t("ph.text");
    buildSelects(); buildShapes(); renderPages(); ext("text"); syncPanel(); render();
}
/* ----- wiring ----- */
function wire() {
    const stage = $("stage");
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", function () { if (EXT.hover && EXT.hover(API, null)) drawOverlay(); });
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);
    stage.addEventListener("dblclick", onDblClick);
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    const ta = $("inlineText");
    ta.addEventListener("blur", function () { stopEditing(true); });
    ta.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); stopEditing(false); stage.focus(); }
        else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); stopEditing(true); stage.focus(); }
        e.stopPropagation();
    });
    document.querySelectorAll("[data-tool]").forEach(function (b) { b.addEventListener("click", function () { setTool(b.dataset.tool); }); });
    $("zoomIn").addEventListener("click", function () { setZoom(view.zoom * 1.25); });
    $("zoomOut").addEventListener("click", function () { setZoom(view.zoom / 1.25); });
    $("zoomFit").addEventListener("click", fitView);
    $("zoomReset").addEventListener("click", function () { setZoom(1); });
    $("shapeGrid").addEventListener("click", function (e) { const b = e.target.closest("[data-shape]"); if (b) addShape(b.dataset.shape); });
    $("shapeSet").addEventListener("change", function () { shapeSet = this.value; if ($("shapeFind")) $("shapeFind").value = ""; buildShapes(); });
    if ($("shapeFind")) $("shapeFind").addEventListener("input", buildShapes);
    $("imageBtn").addEventListener("click", function () { $("imageInput").click(); });
    $("imageInput").addEventListener("change", function () { const f = this.files[0]; this.value = ""; if (f) addPicture(f); });
    $("templateBtn").addEventListener("click", function () { applyTemplate($("templateSel").value); });
    $("pageTabs").addEventListener("click", function (e) { const b = e.target.closest("[data-tab]"); if (b) goPage(+b.dataset.tab); });
    $("pageAdd").addEventListener("click", addPage); $("pageDelete").addEventListener("click", deletePage);
    $("pageName").addEventListener("input", function () { project.pages[project.current].name = this.value.slice(0, 60); renderPages(); scheduleSnapshot(); });
    $("pageName").addEventListener("change", function () { snapshot(); });
    ext("wire");
    $("printBtn").addEventListener("click", printDiagram);
    const stageWrap = $("stageWrap");                                       // a picture file dropped on the drawing area
    stageWrap.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
    stageWrap.addEventListener("drop", function (e) { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) { e.preventDefault(); addPicture(f); } });
    document.querySelectorAll("[data-layout]").forEach(function (b) { b.addEventListener("click", function () { autoLayout(b.dataset.layout); }); });
    $("clearBtn").addEventListener("click", clearAll);
    document.querySelectorAll("[data-act]").forEach(function (b) { b.addEventListener("click", function () { arrange(b.dataset.act); }); });
    fields().forEach(function (el) {
        el.addEventListener("input", function () { applyField(el, false); });
        el.addEventListener("change", function () { applyField(el, true); });
    });
    document.querySelectorAll("[data-page]").forEach(function (el) {
        el.addEventListener("input", function () { applyPage(el, false); });
        el.addEventListener("change", function () { applyPage(el, true); });
    });
    $("undoBtn").addEventListener("click", undo); $("redoBtn").addEventListener("click", redo);
    $("exportSheetsBtn").addEventListener("click", exportSheets);
    $("exportModal").addEventListener("show.bs.modal", function () { ensureSaveBlock(); });
    $("exportSelection").addEventListener("change", function () { if (saveBlock) ensureSaveBlock(); });
    $("exportSaveBtn").addEventListener("click", exportProject);
    $("importSaveBtn").addEventListener("click", function () { const f = $("importProject").files; if (f && f.length) importProject(f); });
    window.addEventListener("resize", render);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { if (!drag) render(); });
    document.addEventListener("keyup", function (e) { if (e.code === "Space") spaceDown = false; });
    document.addEventListener("keydown", function (e) {
        const tag = (e.target && e.target.tagName) || "";
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable);
        if (document.querySelector(".modal.show") || typing || (e.target && e.target.closest && e.target.closest(".modal"))) return;
        const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), step = e.shiftKey ? 1 : doc.page.gridSize;
        // the diagram keys work while the drawing area has the focus, and also right after a click on a button of the page
        // (Align, a shape, a template ...); Space and Enter stay with the button then
        const strict = document.activeElement === stage, onStage = strict || document.activeElement === document.body || tag === "BUTTON";
        if (ctrl && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
        else if (ctrl && k === "s") { e.preventDefault(); exportProject(); }
        else if (!onStage) return;
        else if (e.code === "Space") { if (strict) { e.preventDefault(); spaceDown = true; } }
        else if (ctrl && k === "a") { e.preventDefault(); select(doc.nodes.concat(doc.edges).map(function (i) { return i.id; })); }
        else if (ctrl && k === "c") { e.preventDefault(); copySelected(); }
        else if (ctrl && k === "x") { e.preventDefault(); copySelected(); removeSelected(); }
        else if (ctrl && k === "v") { e.preventDefault(); paste(); }
        else if (ctrl && k === "d") { e.preventDefault(); duplicateSelected(); }
        else if (ctrl && k === "g") { e.preventDefault(); arrange(e.shiftKey ? "ungroup" : "group"); }
        else if (wiring && k === "backspace") { e.preventDefault(); wiring.pts.pop(); wiring.pts.pop(); const q = wiring.pts[wiring.pts.length - 1]; wiring.last = q || wiring.start.p; drawOverlay(); }
        else if (wiring && k === "escape") { e.preventDefault(); if (wiring.pts.length) finishWire(null); else { wiring = null; drawOverlay(); } }
        else if (!ctrl && k === "w" && document.querySelector("[data-tool=wire]")) { e.preventDefault(); setTool(tool === "wire" ? "select" : "wire"); }
        else if (!ctrl && EXT.key && EXT.key(API, k, lastPoint)) { e.preventDefault(); }
        else if (k === "delete" || k === "backspace") { e.preventDefault(); removeSelected(); }
        else if (k === "escape") { connectFrom = null; if (tool !== "select") setTool("select"); else select([]); }
        else if ((k === "f2" || (k === "enter" && strict)) && sel.length === 1) { e.preventDefault(); startEditing(sel[0]); }
        else if (k === "arrowleft") { e.preventDefault(); nudge(-step, 0); }
        else if (k === "arrowright") { e.preventDefault(); nudge(step, 0); }
        else if (k === "arrowup") { e.preventDefault(); nudge(0, -step); }
        else if (k === "arrowdown") { e.preventDefault(); nudge(0, step); }
    });
}

/* The page's light or dark theme: a transparent page is seen on it and the colors left to the drawing ("auto") follow it,
   on the screen and in the saved pictures (DiagramEditor.setTheme). The drawing area shows the theme's own background. */
function followTheme() {
    const cs = getComputedStyle($("stageWrap"));                                       // the theme's background (Bootstrap), else the area's own
    D.setTheme({ surface: cs.getPropertyValue("--bs-body-bg") || cs.backgroundColor });
    if (API && API.ready) { render(); syncPanel(); }
}
function watchTheme() {
    followTheme();
    document.addEventListener("app:theme", function () { setTimeout(followTheme); });
    new MutationObserver(followTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-bs-theme"] });
}

let started = null;
function init(options) {
    if (started) return started;
    const o = options || {};
    if (o.lib) D = o.lib;
    APP = o.app || D.APP;
    SETS = o.sets || ["basic", "flowchart", "uml", "er", "bpmn", "network"];
    TEMPLATE_NAMES = o.templates || ["flowchart", "swimlane", "orgchart", "mindmap", "process", "dfd", "umlClass", "umlUseCase", "er", "bpmn", "network", "venn"];
    SCHEMATIC = !!o.schematic; shapeSet = SETS[0]; EXT = o.extension || {};
    // piece / state / refill: the template's pieces, states and lists (App-Kit's), for the modules built on this interface
    API = { $: $, t: t, svgEl: svgEl, log: log,
        piece: function (name) { return app.piece(name); }, state: function (el, k) { return app.state(el, k); },
        refill: function (holder, lists) { return app.refill(holder, lists); }, fill: function (root, lists) { return app.fill(root, lists); }, status: status, select: select, selNodes: selNodes, selEdges: selEdges, commit: commit,
        render: render, snapshot: snapshot, scheduleSnapshot: scheduleSnapshot, syncPanel: syncPanel, saveFile: saveFile, pageName: pageName,
        shapeNameOf: shapeNameOf, goPage: goPage, centerOn: centerOn, buildShapes: buildShapes, viewCenter: viewCenter, fitView: fitView, shareLink: shareLink,
        get D() { return D; }, get doc() { return doc; }, get project() { return project; }, get sel() { return sel; }, get I18N() { return I18N; } };
    project = D.createProject(); doc = project.pages[0].diagram;
    started = (async function () {
        injectOwnCss();
        // App-Kit: texts, intro, help, journal, autosave + Restore, footer. The undo, the project file and the many
        // shortcuts stay this page's own. base: the app's folder (schematic-editor passes its own).
        app = await createApp({
            slug: SCHEMATIC ? "schematic-editor" : "diagram-editor", name: APP.name, version: APP.version,
            base: o.base || new URL("./", import.meta.url), lang: o.lang || "en",
            template: o.template || new URL("./diagram-editor_tpl.html", import.meta.url), mount: o.mount,   // schematic-editor passes its own
            features: { undo: "own", project: false, shortcuts: false },
            work: { get: getWork, restore: restoreWork },
            onText: function () { if (started && API.ready) applyText(); }
        });
        I18N = app.texts();
        wire();
        watchTheme();
        applyText();
        bgBlock = await mountBackground($("bgBlock"), {
            value: pageBackground(), types: ["transparent", "color", "image"], presets: false,
            onInput: function (bg) { applyBackground(bg, false); },
            onChange: function (bg) { applyBackground(bg, true); }
        });
        autoEnhance({ colors: D.listNamedColors, texts: D.namedColorTexts });
        await mountText();
        setTool("select"); syncPanel(); render();
        D.loadFonts(D.normalize({ nodes: [{ text: "x" }] })).then(render);          // the default family, ready before the first text
        history = []; historyIndex = -1; snapshot(true);
        API.ready = true;
        const m = /^#s=([A-Za-z0-9_-]+)$/.exec(location.hash);                         // opened by a shared link: its project (the saved work stays restorable until something changes)
        if (m) {
            try { await openShared(m[1]); log("action", t("logShared")); } catch (e) { status("danger", t("err.share") + " " + errText(e)); log("error", t("err.share")); }
            try { window.history.replaceState(null, "", location.pathname + location.search); } catch (_) {}   // (history here is the undo list)
        }
        return { getWork: getWork, restoreWork: restoreWork, getDiagram: function () { return doc; }, getProject: function () { return project; },
            setDiagram: function (d) { setDoc(D.normalize(d)); sel = []; syncPanel(); fitView(); snapshot(); }, select: select, addPicture: addPicture };
    })();
    return started;
}

const DiagramEditorUI = Object.assign({ init: init }, DiagramEditor);
export default DiagramEditorUI;
export { init };
export * from "./diagram-editor.js";
