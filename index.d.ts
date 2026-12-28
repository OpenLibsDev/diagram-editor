// Type definitions for @openlibsdev/diagram-editor 1.1.0: the library (src/diagram-editor.js).
// Made from the library's own exports. Documentation: https://openlibs.dev/en/lib/diagram-editor/

/** Diagram model and drawing: flowcharts, org charts, network and electrical diagrams. Shapes, connectors with automatic routing, groups, pages, templates, export to SVG, PNG and PDF. No DOM needed for the model. */
declare const DiagramEditor: {
  /** Text alignments: left, center, right. */
  readonly ALIGNS: readonly any[];
  /** Name, version and release date of the library: {name, version, created}. */
  readonly APP: { readonly name: string; readonly version: string; readonly created?: string; readonly [key: string]: any };
  /** Line end markers: arrows, triangles, diamonds, circle and the ER crow's-foot ends. */
  readonly ARROWS: readonly any[];
  /** Height of a container's title band, in pixels. */
  readonly BAND: number;
  /** Line styles: solid, dashed, dotted (as dash patterns). */
  readonly DASHES: Record<string, any>;
  /** Junction dot modes of a line: auto, on, off. */
  readonly DOTS: readonly any[];
  /** Default properties of a new line: ends, kind, arrows, color, width, style, text. */
  readonly EDGE_DEFAULTS: Record<string, any>;
  /** Export formats and their MIME types. */
  readonly FORMATS: Record<string, any>;
  /** Largest picture kept in a diagram, in bytes of its data URL (3 MB). */
  readonly IMAGE_LIMIT: number;
  /** Line kinds: straight, elbow (right angles), curved. */
  readonly LINE_KINDS: readonly any[];
  /** Smallest width and height of a shape, in pixels. */
  readonly MIN_SIZE: number;
  /** Default properties of a new shape: text, fill, opacity, border, font, alignment. */
  readonly NODE_DEFAULTS: Record<string, any>;
  /** Default page settings: background, transparency, grid, snapping, grid size, margin, junction dots. */
  readonly PAGE_DEFAULTS: Record<string, any>;
  /** Shape types. */
  readonly SHAPES: Record<string, any>;
  /** Shapes by set as the editor offers them: basic, flowchart, UML, ER, BPMN, network, electrical, logic. */
  readonly SHAPE_SETS: Record<string, any>;
  /** Sides a line can attach to: auto, top, right, bottom, left. */
  readonly SIDES: readonly any[];
  /** Ready diagrams. */
  readonly TEMPLATES: Record<string, any>;
  /** Adds a bend where the line passes near a point; returns its index, or -1. */
  readonly addBend: (d?: any, e?: any, x?: any, y?: any) => any;
  /** Connects two shapes. */
  readonly addEdge: (d?: any, from?: any, to?: any, props?: any) => any;
  /** Adds a shape at a point. */
  readonly addNode: (d?: any, type?: any, x?: any, y?: any, props?: any) => any;
  /** Aligns items. */
  readonly align: (d?: any, ids?: any, how?: any) => any;
  /** Point in the middle of a side of a shape's outline (taking rotation into account). */
  readonly anchor: (n?: any, side?: any) => any;
  /** Box around the given items (or all of them); null for an empty diagram. */
  readonly bounds: (d?: any, ids?: any) => any;
  /** Deep copy of a diagram. */
  readonly clone: (d?: any) => any;
  /** The colors a shape or line is really drawn with: the "auto" ones worked out for its page — fill, stroke, text color and the color under its text. */
  readonly colorsOf: (d?: any, it?: any, opts?: any) => any;
  /** Shapes lying inside a container. */
  readonly contents: (d?: any, c?: any) => any;
  /** Creates an empty diagram. */
  readonly createDiagram: () => any;
  /** Creates a project with pages. */
  readonly createProject: () => any;
  /** CSS font string of an item (style, weight, size, family). */
  readonly cssFont: (it?: any) => any;
  /** Box of the page decoration (for example a drawing frame) set with setDecorations, or null. */
  readonly decorationBox: (d?: any) => any;
  /** Distance from a point to a line segment. */
  readonly distToSegment: (p?: any, a?: any, b?: any) => any;
  /** Spaces items evenly. */
  readonly distribute: (d?: any, ids?: any, axis?: any) => any;
  /** Draws primitives (from primitives()) on a canvas 2D context. */
  readonly drawPrimitives: (ctx?: any, prims?: any) => any;
  /** Copies items and pastes them shifted by (dx, dy); returns the new ids. */
  readonly duplicate: (d?: any, ids?: any, dx?: any, dy?: any) => any;
  /** The topmost line passing near a point, or null. */
  readonly edgeAt: (d?: any, x?: any, y?: any, tol?: any) => any;
  /** Where a line really ends: [start, end], each with point, side, pin and whether it is free. */
  readonly edgeEnds: (d?: any, e?: any) => any;
  /** Makes an electrical symbol shape from its size and drawing (lines, pins, label place), for registerShape. */
  readonly electricShape: (W?: any, H?: any, o?: any) => any;
  /** Area to export: the given items with their outside labels, or the whole diagram with its decoration. */
  readonly exportBox: (d?: any, ids?: any) => any;
  /** Copies a part of a diagram (shapes and the lines between them) as a piece to insert elsewhere. */
  readonly extract: (d?: any, ids?: any) => any;
  /** A shape or a line by its id. */
  readonly find: (d?: any, id?: any) => any;
  /** A line by its id, or null. */
  readonly findEdge: (d?: any, id?: any) => any;
  /** Finds a named color by its name in the given language ("dark blue" → #00008b). */
  readonly findNamedColor: (text?: any, lang?: any) => Promise<any>;
  /** A shape by its id, or null. */
  readonly findNode: (d?: any, id?: any) => any;
  /** Groups items. */
  readonly group: (d?: any, ids?: any) => any;
  /** Inserts a piece made by extract, shifted by (dx, dy); groups get new names. Returns the new ids. */
  readonly insert: (d?: any, part?: any, dx?: any, dy?: any) => any;
  /** Ids of the shapes and lines entirely inside a rectangle. */
  readonly itemsInRect: (d?: any, box?: any) => any;
  /** Points where junction dots are drawn (T joints and crossings of three or more wires). */
  readonly junctions: (d?: any) => any;
  /** Where the outside label of a symbol goes: below, above or to the right. */
  readonly labelPlace: (n?: any) => any;
  /** Text of a symbol's label: designator, value and text, one per line. */
  readonly labelText: (n?: any) => any;
  /** Arranges shapes as a tree. */
  readonly layoutTree: (d?: any, opts?: any) => any;
  /** Lists the named colors with their names in the given language. */
  readonly listNamedColors: (lang?: any) => Promise<any>;
  /** Loads the font files of every family the diagram uses, so drawing and measuring use the real fonts. */
  readonly loadFonts: (d?: any) => Promise<any>;
  /** Loads every picture of the diagram before drawing. */
  readonly loadImages: (d?: any) => any;
  /** The diagram as SVG elements without the <svg> around them (to put into your own SVG). */
  readonly markup: (d?: any, opts?: any) => any;
  /** Moves items. */
  readonly move: (d?: any, ids?: any, dx?: any, dy?: any) => any;
  /** Moves one segment of a line as it is drawn by (dx, dy). */
  readonly moveSegment: (d?: any, e?: any, k?: any, dx?: any, dy?: any) => any;
  /** Labels of the color field in the given language (the texts of the color picker), English for a missing language. */
  readonly namedColorTexts: (lang?: any) => Promise<any>;
  /** Index of the pin of a shape nearest to a point, or -1. */
  readonly nearestPin: (n?: any, x?: any, y?: any, toward?: any) => any;
  /** The topmost shape under a point (a container only on its title band and border). */
  readonly nodeAt: (d?: any, x?: any, y?: any, pad?: any) => any;
  /** Any object → a valid diagram: unknown values replaced by defaults, ids made unique, broken lines removed. */
  readonly normalize: (d?: any) => any;
  /** Any object → a valid project with pages. */
  readonly normalizeProject: (p?: any) => any;
  /** Changes the drawing order of shapes: front, back, forward, backward. */
  readonly order: (d?: any, ids?: any, how?: any) => any;
  /** Right-angle polyline from one point through via points to another, leaving and entering along the given sides. */
  readonly orthoThrough: (a?: any, sa?: any, vias?: any, b?: any, sb?: any) => any;
  /** The page’s picture (page.image: {src, fit: cover|contain|stretch|tile, opacity}) as SVG elements filling the given area, to put under the drawing in your own SVG; "" when there is none. toSVG, toCanvas and toBlob draw it themselves. */
  readonly pageImageMarkup: (d?: any, box?: any, id?: any) => any;
  /** JSON → diagram or project. */
  readonly parse: (data?: any) => any;
  /** Pins of a shape as seen (electrical and logic symbols): [{x, y, side}]. */
  readonly pins: (n?: any) => any;
  /** The diagram as a list of drawing primitives (paths, texts, pictures), ready for canvas or SVG. */
  readonly primitives: (d?: any, opts?: any) => any;
  /** Adds a shape type. */
  readonly registerShape: (type?: any, shape?: any) => any;
  /** Removes items. */
  readonly remove: (d?: any, ids?: any) => any;
  /** Removes a bend of a line by its index. */
  readonly removeBend: (e?: any, i?: any) => any;
  /** Removes all manual bends of a line (back to automatic routing). */
  readonly resetBends: (e?: any) => any;
  /** Turns shapes by a quarter turn (1: clockwise, -1: counter-clockwise) around their centres. */
  readonly rotate: (d?: any, ids?: any, dir?: any) => any;
  /** Recomputes the path of a connector. */
  readonly route: (d?: any, e?: any) => any;
  /** Scales SVG path data (M L H V Q C A Z) by sx and sy. */
  readonly scalePath: (d?: any, sx?: any, sy?: any) => any;
  /** Diagram or project → JSON. */
  readonly serialize: (x?: any) => any;
  /** Turns junction dots at wire corners on or off. */
  readonly setCornerJoins: (on?: any) => any;
  /** Sets a function that draws a page decoration (for example a drawing frame and title block). */
  readonly setDecorations: (fn?: any) => any;
  /** Sets a function called on every project being opened (to migrate or complete its data). */
  readonly setProjectHook: (fn?: any) => any;
  /** Sets a function that formats designators in labels. */
  readonly setRefText: (fn?: any) => any;
  /** Sets the color a transparent page is seen on — the light or dark background of your page: setTheme({ surface: "#212529" }). The "auto" colors follow it. */
  readonly setTheme: (o?: any) => any;
  /** How a diagram is cut into A4 sheets at real size: orientation, columns, rows, tile size. */
  readonly sheetPlan: (box?: any) => any;
  /** Rounds a coordinate to the grid when snapping is on. */
  readonly snap: (d?: any, v?: any) => any;
  /** Splits a wire at a point with a junction; returns the junction shape, or null. */
  readonly splitWire: (d?: any, edgeId?: any, x?: any, y?: any) => any;
  /** A ready diagram by template name, with your own texts. */
  readonly template: (name?: any, texts?: any) => any;
  /** Box where a shape's text is placed, with its lines and alignment. */
  readonly textBox: (n?: any) => any;
  /** Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values. */
  readonly textFontData: Record<string, any>;
  /** Diagram as a file: svg, png, jpeg, webp, pdf. */
  readonly toBlob: (d?: any, format?: any, opts?: any) => Promise<any>;
  /** Diagram as a <canvas>. */
  readonly toCanvas: (d?: any, opts?: any) => any;
  /** Diagram as SVG. */
  readonly toSVG: (d?: any, opts?: any) => any;
  /** Ungroups the groups of the given items; returns how many shapes left a group. */
  readonly ungroup: (d?: any, ids?: any) => any;
  /** Everything a shape takes in the picture: its box and an outside label. */
  readonly visualBox: (n?: any) => any;
  /** Point on the nearest wire within a distance, or null (a dropped wire end lands there). */
  readonly wirePoint: (d?: any, x?: any, y?: any, tol?: any, except?: any) => any;
  /** The ids plus the contents of every container among them. */
  readonly withContents: (d?: any, ids?: any) => any;
  /** The ids plus the other members of their groups. */
  readonly withGroups: (d?: any, ids?: any) => any;
  /** Splits text into lines no wider than a width (words kept whole). */
  readonly wrapText: (text?: any, it?: any, maxWidth?: any) => any;
};
export default DiagramEditor;

export declare const ALIGNS: typeof DiagramEditor["ALIGNS"];
export declare const APP: typeof DiagramEditor["APP"];
export declare const ARROWS: typeof DiagramEditor["ARROWS"];
export declare const BAND: typeof DiagramEditor["BAND"];
export declare const DASHES: typeof DiagramEditor["DASHES"];
export declare const DOTS: typeof DiagramEditor["DOTS"];
export declare const EDGE_DEFAULTS: typeof DiagramEditor["EDGE_DEFAULTS"];
export declare const FORMATS: typeof DiagramEditor["FORMATS"];
export declare const IMAGE_LIMIT: typeof DiagramEditor["IMAGE_LIMIT"];
export declare const LINE_KINDS: typeof DiagramEditor["LINE_KINDS"];
export declare const MIN_SIZE: typeof DiagramEditor["MIN_SIZE"];
export declare const NODE_DEFAULTS: typeof DiagramEditor["NODE_DEFAULTS"];
export declare const PAGE_DEFAULTS: typeof DiagramEditor["PAGE_DEFAULTS"];
export declare const SHAPES: typeof DiagramEditor["SHAPES"];
export declare const SHAPE_SETS: typeof DiagramEditor["SHAPE_SETS"];
export declare const SIDES: typeof DiagramEditor["SIDES"];
export declare const TEMPLATES: typeof DiagramEditor["TEMPLATES"];
export declare const addBend: typeof DiagramEditor["addBend"];
export declare const addEdge: typeof DiagramEditor["addEdge"];
export declare const addNode: typeof DiagramEditor["addNode"];
export declare const align: typeof DiagramEditor["align"];
export declare const anchor: typeof DiagramEditor["anchor"];
export declare const bounds: typeof DiagramEditor["bounds"];
export declare const clone: typeof DiagramEditor["clone"];
export declare const colorsOf: typeof DiagramEditor["colorsOf"];
export declare const contents: typeof DiagramEditor["contents"];
export declare const createDiagram: typeof DiagramEditor["createDiagram"];
export declare const createProject: typeof DiagramEditor["createProject"];
export declare const cssFont: typeof DiagramEditor["cssFont"];
export declare const decorationBox: typeof DiagramEditor["decorationBox"];
export declare const distToSegment: typeof DiagramEditor["distToSegment"];
export declare const distribute: typeof DiagramEditor["distribute"];
export declare const drawPrimitives: typeof DiagramEditor["drawPrimitives"];
export declare const duplicate: typeof DiagramEditor["duplicate"];
export declare const edgeAt: typeof DiagramEditor["edgeAt"];
export declare const edgeEnds: typeof DiagramEditor["edgeEnds"];
export declare const electricShape: typeof DiagramEditor["electricShape"];
export declare const exportBox: typeof DiagramEditor["exportBox"];
export declare const extract: typeof DiagramEditor["extract"];
export declare const find: typeof DiagramEditor["find"];
export declare const findEdge: typeof DiagramEditor["findEdge"];
export declare const findNamedColor: typeof DiagramEditor["findNamedColor"];
export declare const findNode: typeof DiagramEditor["findNode"];
export declare const group: typeof DiagramEditor["group"];
export declare const insert: typeof DiagramEditor["insert"];
export declare const itemsInRect: typeof DiagramEditor["itemsInRect"];
export declare const junctions: typeof DiagramEditor["junctions"];
export declare const labelPlace: typeof DiagramEditor["labelPlace"];
export declare const labelText: typeof DiagramEditor["labelText"];
export declare const layoutTree: typeof DiagramEditor["layoutTree"];
export declare const listNamedColors: typeof DiagramEditor["listNamedColors"];
export declare const loadFonts: typeof DiagramEditor["loadFonts"];
export declare const loadImages: typeof DiagramEditor["loadImages"];
export declare const markup: typeof DiagramEditor["markup"];
export declare const move: typeof DiagramEditor["move"];
export declare const moveSegment: typeof DiagramEditor["moveSegment"];
export declare const namedColorTexts: typeof DiagramEditor["namedColorTexts"];
export declare const nearestPin: typeof DiagramEditor["nearestPin"];
export declare const nodeAt: typeof DiagramEditor["nodeAt"];
export declare const normalize: typeof DiagramEditor["normalize"];
export declare const normalizeProject: typeof DiagramEditor["normalizeProject"];
export declare const order: typeof DiagramEditor["order"];
export declare const orthoThrough: typeof DiagramEditor["orthoThrough"];
export declare const pageImageMarkup: typeof DiagramEditor["pageImageMarkup"];
export declare const parse: typeof DiagramEditor["parse"];
export declare const pins: typeof DiagramEditor["pins"];
export declare const primitives: typeof DiagramEditor["primitives"];
export declare const registerShape: typeof DiagramEditor["registerShape"];
export declare const remove: typeof DiagramEditor["remove"];
export declare const removeBend: typeof DiagramEditor["removeBend"];
export declare const resetBends: typeof DiagramEditor["resetBends"];
export declare const rotate: typeof DiagramEditor["rotate"];
export declare const route: typeof DiagramEditor["route"];
export declare const scalePath: typeof DiagramEditor["scalePath"];
export declare const serialize: typeof DiagramEditor["serialize"];
export declare const setCornerJoins: typeof DiagramEditor["setCornerJoins"];
export declare const setDecorations: typeof DiagramEditor["setDecorations"];
export declare const setProjectHook: typeof DiagramEditor["setProjectHook"];
export declare const setRefText: typeof DiagramEditor["setRefText"];
export declare const setTheme: typeof DiagramEditor["setTheme"];
export declare const sheetPlan: typeof DiagramEditor["sheetPlan"];
export declare const snap: typeof DiagramEditor["snap"];
export declare const splitWire: typeof DiagramEditor["splitWire"];
export declare const template: typeof DiagramEditor["template"];
export declare const textBox: typeof DiagramEditor["textBox"];
export declare const textFontData: typeof DiagramEditor["textFontData"];
export declare const toBlob: typeof DiagramEditor["toBlob"];
export declare const toCanvas: typeof DiagramEditor["toCanvas"];
export declare const toSVG: typeof DiagramEditor["toSVG"];
export declare const ungroup: typeof DiagramEditor["ungroup"];
export declare const visualBox: typeof DiagramEditor["visualBox"];
export declare const wirePoint: typeof DiagramEditor["wirePoint"];
export declare const withContents: typeof DiagramEditor["withContents"];
export declare const withGroups: typeof DiagramEditor["withGroups"];
export declare const wrapText: typeof DiagramEditor["wrapText"];
