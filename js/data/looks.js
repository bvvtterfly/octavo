/* The three layers of appearance: Room (the interface), Page (the reading surface), Type (typography and layout).
 * Each is chosen, changed and saved on its own; an identity is just a well-matched set of all three. */

/* ---------- Type ---------- */
export const TYPE = {
  face: 'garamond', heads: 'same', arab: 'amiri', size: 19, weight: 400, lh: 1.52, ls: 0, ps: 0, ind: 1.4, align: 'auto', hyph: true, figs: 'old', liga: true,
  hscale: 1, hstyle: 'classic', quote: 'indent',
};
export const ALIGN = [['auto', 'Automatic'], ['justify', 'Justified'], ['left', 'Ragged'], ['center', 'Centred']];
export const HEADS = [['classic', 'Classical', 'Centred, with small capitals below'], ['italic', 'Italic', 'Centred and slanted'], ['capitals', 'Capitals', 'Spaced capitals, centred'], ['journal', 'Journal', 'Large, to the left'], ['bold', 'Scholarly', 'Bold, to the left, clearly ranked'], ['plain', 'Plain', 'As quiet as the text']];
export const QUOTES = [['indent', 'Set in'], ['small', 'Set in, smaller'], ['italic', 'Italic'], ['rule', 'Line at the side'], ['marks', 'Hanging mark']];

/* ---------- Layout ---------- */
export const LAYOUT = { flow: 'scroll', width: 64, mx: 26, my: 40, spread: 'auto', turn: 'slide', progress: 'folio', pageno: 'margin', head: true };
export const TURNS = [['slide', 'Slide'], ['leaf', 'Leaf'], ['fade', 'Fade'], ['none', 'At once']];
export const PROGRESS = [['folio', 'Page number'], ['line', 'Thin line'], ['ribbon', 'Ribbon'], ['none', 'Nothing']];
export const PAGENO = [['margin', 'In the margin'], ['inline', 'In the text'], ['off', 'Hidden']];

/* ---------- Page ---------- */
export const PAGE = {
  id: 'antique', paper: '#f3e7ce', ink: '#35281b', accent: '#8a2f24', texture: 'laid', tex: 0.7, frame: 'none', opening: 'flower', drop: 'accent', lead: true, divider: 'hedera', density: 'calm', tint: true,
};
export const TEXTURES = [['none', 'None'], ['wove', 'Wove'], ['laid', 'Laid'], ['parchment', 'Parchment'], ['linen', 'Linen']];
export const FRAMES = [['none', 'None'], ['rule', 'Fine rule'], ['double', 'Double rule'], ['corners', 'Corners'], ['margins', 'Side rules']];
export const OPENINGS = [['plain', 'Plain'], ['rule', 'Rule'], ['swell', 'Swelled rule'], ['flower', 'Flower'], ['lozenge', 'Lozenge'], ['vine', 'Vine']];
export const DROPS = [['none', 'None'], ['ink', 'Plain'], ['accent', 'In colour'], ['raised', 'Raised'], ['foliate', 'Foliated']];
export const DIVIDERS = [['space', 'White space'], ['stars', 'Stars'], ['asterism', 'Asterism'], ['hedera', 'Ivy leaf'], ['lozenge', 'Lozenge'], ['rule', 'Short rule'], ['flourish', 'Flourish']];
export const DENSITY = [['close', 'Close'], ['calm', 'Calm'], ['airy', 'Airy']];

const page = (id, name, paper, ink, accent, more = {}) => ({ id, name, ...PAGE, id, paper, ink, accent, ...more });
export const PAGES = [
  page('antique', 'Antique', '#f3e7ce', '#35281b', '#8a2f24', { name: 'Antique', texture: 'laid', tex: 0.7, opening: 'flower', drop: 'accent', divider: 'hedera' }),
  page('vellum', 'Vellum', '#efe1c2', '#2f2418', '#1f4480', { texture: 'parchment', tex: 0.9, opening: 'vine', drop: 'foliate', divider: 'lozenge' }),
  page('ivory', 'Ivory', '#faf6ea', '#2b2723', '#7a2a2a', { texture: 'wove', tex: 0.45, opening: 'rule', drop: 'ink', divider: 'asterism' }),
  page('press', 'Press', '#ffffff', '#141414', '#c3161c', { texture: 'none', opening: 'plain', drop: 'accent', divider: 'stars', lead: false }),
  page('scholar', 'Scholar', '#fbfaf6', '#23262b', '#1f3f6b', { texture: 'none', opening: 'rule', drop: 'none', divider: 'rule', lead: false }),
  page('slate', 'E-paper', '#e6e5df', '#26261f', '#4d5b4f', { texture: 'none', opening: 'plain', drop: 'none', divider: 'stars', lead: false }),
  page('sage', 'Sage', '#e4e9dc', '#27301f', '#5b5a1f', { texture: 'wove', tex: 0.4, opening: 'swell', drop: 'ink', divider: 'flourish' }),
  page('rose', 'Salmon', '#fbe6d4', '#33241c', '#8c3b2e', { texture: 'none', opening: 'rule', drop: 'ink', divider: 'stars' }),
  page('candle', 'Candlelight', '#241b13', '#dfc9a4', '#d19a4c', { texture: 'laid', tex: 0.5, opening: 'flower', drop: 'accent', divider: 'hedera' }),
  page('night', 'Midnight', '#1b1714', '#cfc2ab', '#b8975a', { texture: 'none', opening: 'flower', drop: 'accent', divider: 'hedera' }),
  page('charcoal', 'Charcoal', '#202124', '#d3d2cd', '#9db4c8', { texture: 'none', opening: 'plain', drop: 'none', divider: 'stars', lead: false }),
  page('black', 'Black', '#000000', '#b9b2a6', '#a98b5b', { texture: 'none', opening: 'plain', drop: 'none', divider: 'stars', lead: false }),
];

/* ---------- Reading presets: typography, spacing and habits of reading together ---------- */
export const PRESETS = [
  { id: 'literature', name: 'Literature', note: 'Garamond, justified, with indents instead of gaps, as novels are set.', type: { ...TYPE, face: 'garamond', size: 20, lh: 1.5, ind: 1.4, ps: 0, align: 'justify', hstyle: 'classic', quote: 'indent', figs: 'old' }, layout: { width: 62, mx: 28, my: 44, flow: 'pages', turn: 'slide', progress: 'folio' } },
  { id: 'academic', name: 'Academic', note: 'Source Serif with clear headings and space between paragraphs.', type: { ...TYPE, face: 'sourceserif', size: 18, lh: 1.56, ind: 0, ps: 0.72, align: 'left', hstyle: 'bold', quote: 'small', figs: 'lining' }, layout: { width: 70, mx: 24, my: 36, flow: 'scroll', progress: 'folio', pageno: 'margin' } },
  { id: 'general', name: 'Everyday', note: 'Literata, a little larger, with even spacing. Suits anything.', type: { ...TYPE, face: 'literata', size: 18, lh: 1.62, ind: 0, ps: 0.8, align: 'left', hstyle: 'plain', quote: 'rule', figs: 'lining' }, layout: { width: 66, mx: 24, my: 36, flow: 'scroll', progress: 'line' } },
  { id: 'philosophy', name: 'Philosophy', note: 'Short lines and generous leading, for sentences that need time.', type: { ...TYPE, face: 'crimson', size: 20.5, lh: 1.66, ind: 1.5, ps: 0.3, align: 'auto', hstyle: 'italic', quote: 'indent', figs: 'old' }, layout: { width: 56, mx: 32, my: 48, flow: 'scroll', progress: 'folio', pageno: 'margin' } },
  { id: 'papers', name: 'Research papers', note: 'Compact and well ranked, with the numbers of the printed pages at hand.', type: { ...TYPE, face: 'sourceserif', heads: 'sourcesans', size: 17, lh: 1.5, ind: 0, ps: 0.62, align: 'left', hstyle: 'bold', hscale: 0.92, quote: 'small', figs: 'lining' }, layout: { width: 74, mx: 20, my: 30, flow: 'scroll', progress: 'line', pageno: 'margin' } },
  { id: 'casual', name: 'Casual', note: 'Lora, open and friendly, for essays and articles.', type: { ...TYPE, face: 'lora', size: 18.5, lh: 1.66, ind: 0, ps: 0.9, align: 'left', hstyle: 'journal', quote: 'marks', figs: 'old' }, layout: { width: 60, mx: 26, my: 36, flow: 'scroll', progress: 'line' } },
];

/* ---------- Rooms ---------- */
export const ROOMS = [
  { id: 'library', name: 'The Old Library', note: 'Walnut shelves, lamplight, a little gilt.', page: 'antique', type: { ...TYPE, face: 'caslon', size: 17.5, lh: 1.6, ind: 1.5, align: 'justify', hstyle: 'classic', quote: 'indent' }, swatch: ['#2a1a10', '#efe0c2', '#c9a25a', '#5e1f1a'] },
  { id: 'journal', name: 'The Literary Journal', note: 'White paper, black ink, one red. The page does the talking.', page: 'press', type: { ...TYPE, face: 'newsreader', heads: 'bodoni', size: 19.5, lh: 1.54, ind: 1.3, align: 'auto', hstyle: 'journal', quote: 'indent' }, swatch: ['#ffffff', '#141414', '#c3161c', '#efece6'] },
  { id: 'renaissance', name: 'The Renaissance', note: 'Vellum, foliated initials, rubric and lapis.', page: 'vellum', type: { ...TYPE, face: 'garamond', heads: 'fell', size: 20, lh: 1.5, ind: 1.4, align: 'justify', hstyle: 'classic', quote: 'italic' }, swatch: ['#eadbb8', '#2f2418', '#a3281e', '#1f4480'] },
  { id: 'study', name: 'The Academic Study', note: 'Neutral, orderly, made for work with sources.', page: 'scholar', type: { ...TYPE, face: 'sourceserif', heads: 'same', size: 18, lh: 1.56, ind: 0, ps: 0.7, align: 'left', hstyle: 'bold', quote: 'small', figs: 'lining' }, swatch: ['#f2f1ec', '#1f2f4a', '#8b7a4f', '#ffffff'] },
  { id: 'modern', name: 'The Modern Reader', note: 'Clean and light. Nothing between you and the text.', page: 'press', pageMore: { accent: '#2f5d50', drop: 'none', opening: 'plain', paper: '#fdfdfb', ink: '#1d1f1e' }, type: { ...TYPE, face: 'literata', size: 18, lh: 1.62, ind: 0, ps: 0.8, align: 'left', hstyle: 'plain', quote: 'rule', figs: 'lining' }, swatch: ['#fdfdfb', '#1d1f1e', '#2f5d50', '#eef0ec'] },
  { id: 'midnight', name: 'The Midnight Reader', note: 'Brown and charcoal, cream letters, soft contrast.', page: 'night', type: { ...TYPE, face: 'alegreya', size: 19.5, lh: 1.56, ind: 1.4, align: 'auto', hstyle: 'classic', quote: 'indent' }, swatch: ['#1a1613', '#d9cbb3', '#b8975a', '#2c251f'] },
];
export const pageById = id => PAGES.find(p => p.id === id) || PAGES[0];
export const roomById = id => ROOMS.find(r => r.id === id) || ROOMS[0];
/** The page a room proposes. */
export const roomPage = r => ({ ...pageById(r.page), ...(r.pageMore || {}), id: r.page });

/* ---------- a room of one kind, a page of another ---------- */
const preset = id => PRESETS.find(p => p.id === id).type;
export const PAIRS = [
  { id: 'clean', name: 'Old walls, clean page', note: 'The Renaissance around you, and nothing but type on the page.', room: 'renaissance', page: { ...pageById('scholar'), paper: '#fdfcf8', opening: 'plain', drop: 'none', divider: 'stars', accent: '#9a2a1e' }, type: preset('general') },
  { id: 'amber', name: 'Parchment letters at night', note: 'A dark room, a dark page, and warm letters the colour of parchment.', room: 'midnight', page: { ...pageById('candle'), ink: '#e6cf9f' }, type: { ...TYPE, face: 'caslon', size: 17.5, lh: 1.62, ind: 1.5 } },
  { id: 'antique', name: 'Antique paper, modern letters', note: 'Laid paper with a clear contemporary face and even spacing.', room: 'modern', page: { ...pageById('antique'), drop: 'none', opening: 'rule', lead: false, divider: 'stars' }, type: { ...TYPE, face: 'sourcesans', size: 18, lh: 1.62, ind: 0, ps: .8, align: 'left', hstyle: 'bold', quote: 'rule', figs: 'lining' } },
  { id: 'essay', name: 'The journal in Baskerville', note: 'A white review around you, and an essay on ivory paper.', room: 'journal', page: pageById('ivory'), type: { ...TYPE, face: 'baskerville', size: 18, lh: 1.6, ind: 1.4, hstyle: 'italic' } },
];

/* ---------- ready colours for the interface ---------- */
export const TINTS = [
  { name: 'Burgundy', bg: '#3a1418', fg: '#f0dccb', sheet: '#f6ebdd', sfg: '#3a1f1c', accent: '#b98a3e' }, { name: 'Bottle green', bg: '#16281f', fg: '#e3e0cb', sheet: '#f1eedd', sfg: '#1d2b23', accent: '#a98638' },
  { name: 'Ink blue', bg: '#152238', fg: '#dfe3e6', sheet: '#f4f2ea', sfg: '#1b2536', accent: '#b8924b' }, { name: 'Aubergine', bg: '#271b2e', fg: '#e6dbe4', sheet: '#f3ecef', sfg: '#2d2033', accent: '#b1853f' },
  { name: 'Stone', bg: '#dcd8cd', fg: '#2c2a26', sheet: '#f7f5ef', sfg: '#2c2a26', accent: '#7a4a2b' }, { name: 'Old rose', bg: '#ecd9d0', fg: '#40252a', sheet: '#faf1ec', sfg: '#40252a', accent: '#93394a' },
];
