/* Octavo's own icons: one pen, 24 units, drawn like small engravings of things found in a library. */
import { html } from './h.js';

const P = {
  lamp: 'M8.5 4h7l3 8h-13zM12 12v7.5M8 19.5h8M15.5 12v2.4',
  books: 'M4 4.5h3.6v15H4zM7.6 6.5h3.4v13H7.6zM12.6 6.4l3.3-.9 3.9 13.6-3.4 1zM4 8h3.6M4 16.5h3.6M13.3 9l3.3-.9',
  quill: 'M20 3.5c-7 .3-12.3 4.3-13.5 12.5 6.5.3 11.5-3.5 13.5-12.5zM4 20.5c1.5-5 5-9.3 10-12.2M9.8 12.5h4M8 15.3h3',
  glass: 'M6.5 3.5h11M6.5 20.5h11M8 3.5c0 4.5 2.7 5.7 4 8.5 1.3-2.8 4-4 4-8.5M8 20.5c0-4.5 2.7-5.7 4-8.5 1.3 2.8 4 4 4 8.5M9.8 7.2h4.4',
  brush: 'M20 3.5c-4 1.8-8.3 5.6-10.3 9l1.9 1.8c3.2-2.3 6.8-6.7 8.4-10.8zM9 13.4c-2.5.1-3.3 1.7-3.5 3.4-.2 1.5-.8 2.5-2 3.2 3.6 1 7.5-.5 7.7-4.3',
  sliders: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5M15 5v4M9 10v4M13 15v4',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.8l4.5 4.4L19 7',
  search: 'M10.8 17.6a6.8 6.8 0 100-13.6 6.8 6.8 0 000 13.6zM15.8 15.8L20.5 20.5',
  back: 'M20 12H4.5M10.5 6l-6 6 6 6', next: 'M4 12h15.5M13.5 6l6 6-6 6', left: 'M14.5 5.5L8 12l6.5 6.5', right: 'M9.5 5.5L16 12l-6.5 6.5', up: 'M5.5 14.5L12 8l6.5 6.5', down: 'M5.5 9.5L12 16l6.5-6.5',
  more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', ribbon: 'M7 3.5h10v17l-5-4.3-5 4.3z',
  contents: 'M4 6h10M4 12h8M4 18h11M17.5 6h.01M20 6h.01M15.5 12h.01M18 12h.01M20 12h.01M18.5 18h.01M20 18h.01',
  notes: 'M5 3.5h14v17H5zM8.5 3.5v17M11.5 8h4.5M11.5 11.5h4.5M11.5 15h2.5', pencil: 'M4.5 19.5l1-4.2L16.3 4.5l3.2 3.2L8.7 18.5zM14 6.8l3.2 3.2',
  marker: 'M14.5 3.8l5.7 5.7-7.4 7.4H8.5l-1.4-1.4v-4.3zM7.8 14.8l1.5 1.5M4 20.5h16', underline: 'M7 4v7a5 5 0 0010 0V4M5 20h14',
  original: 'M6 3.5h8.5L18.5 7.5v13H6zM14.5 3.5v4h4M9 11h6.5M9 14h6.5M9 17h4', compare: 'M3.5 5h7v14h-7zM13.5 5h7v14h-7zM5.7 8.5h2.6M5.7 11.5h2.6M5.7 14.5h2.6M15.7 8.5h2.6M15.7 11.5h2.6M15.7 14.5h2.6',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', contract: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  star: 'M12 3.8l2.3 5.3 5.7.5-4.3 3.8 1.3 5.6-5-3-5 3 1.3-5.6L4 9.6l5.7-.5z', folder: 'M3.5 6h6l2 2.2h9v11h-17zM3.5 11h17', tag: 'M4 4h7.5L20 12.5 12.5 20 4 11.5zM8 8v.01', list: 'M8.5 6H20M8.5 12H20M8.5 18H20M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  trash: 'M5 6.5h14M9.5 6.5V4h5v2.5M7 6.5l.8 13.5h8.4L17 6.5M10.3 10v6.5M13.7 10v6.5', undo: 'M8.5 5L4.5 9l4 4M4.5 9H14a5.5 5.5 0 010 11H9', refresh: 'M19.5 12a7.5 7.5 0 11-2.3-5.4M19.5 3.8v4h-4',
  info: 'M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 11v5.5M12 7.8v.01', warn: 'M12 4L21 19.5H3zM12 10v4.5M12 17v.01', sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6', moon: 'M19.5 14.2A8 8 0 119.8 4.5a6.3 6.3 0 009.7 9.7z',
  sort: 'M7 5v14M4 16l3 3 3-3M12.5 6.5H20M12.5 12H18M12.5 17.5h3', covers: 'M4 4h6.5v7.5H4zM13.5 4H20v7.5h-6.5zM4 14.5h6.5V20H4zM13.5 14.5H20V20h-6.5z', spines: 'M4 4v16M7 4v16M10.5 6v14M14 4v16M17 7v13M20 4v16M3 20.5h18', rows: 'M4 5h4v5H4zM4 14h4v5H4zM11 6.5h9M11 9h6M11 15.5h9M11 18h6',
  copy: 'M8.5 8.5H19V20H8.5zM15.5 8.5V4H5v11.5h3.5', external: 'M10 5H5v14h14v-5M13.5 4.5h6v6M19 5l-8.5 8.5', quote: 'M9.5 7c-3 .8-4.5 2.8-4.5 6v4h5v-5H7.5c0-1.5.7-2.5 2.3-3.1zM18.5 7c-3 .8-4.5 2.8-4.5 6v4h5v-5h-2.5c0-1.5.7-2.5 2.3-3.1z',
  share: 'M13.4 4.8 20 10.6l-6.6 5.8v-3.5c-4.3 0-7 1.4-9.1 5.1.4-5.9 3.5-9.5 9.1-9.8z',
  cloud: 'M7 18.5a4 4 0 01-.5-8 5.5 5.5 0 0110.6-1.3A4.7 4.7 0 0117 18.5z', cloudoff: 'M9 6.2a5.5 5.5 0 018.1 3A4.7 4.7 0 0119.5 17M15.5 18.5H7a4 4 0 01-.5-8M4 4l16 16.5', download: 'M12 4v11M7.5 10.8L12 15.2l4.5-4.4M4.5 19.5h15', upload: 'M12 15.5V4.5M7.5 8.8L12 4.5l4.5 4.3M4.5 19.5h15',
  keyboard: 'M3 6.5h18v11H3zM6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7.5 14h9', justify: 'M4 6h16M4 10h16M4 14h16M4 18h16', alignleft: 'M4 6h16M4 10h11M4 14h14M4 18h8', aligncenter: 'M4 6h16M7 10h10M5 14h14M8 18h8', auto: 'M4 6h16M4 10h16M4 14h12M4 18h7M18 13.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z',
  scroll: 'M7 3.5h10v17H7zM12 7.5v9M9.8 14.5l2.2 2.2 2.2-2.2', pages: 'M12 6c-2-1.5-4.7-2-8-2v14c3.3 0 6 .5 8 2 2-1.5 4.7-2 8-2V4c-3.3 0-6 .5-8 2zM12 6v14', lock: 'M6 10.5h12v9.5H6zM8.5 10.5V8a3.5 3.5 0 017 0v2.5M12 14v2.5', eye: 'M2.8 12C5 8 8.2 6 12 6s7 2 9.2 6c-2.2 4-5.4 6-9.2 6s-7-2-9.2-6zM12 15a3 3 0 100-6 3 3 0 000 6z',
  type: 'M4 18.5L8.5 6 13 18.5M5.5 14.5h6M16.7 18.5a2.7 2.7 0 100-5.4 2.7 2.7 0 000 5.4zM19.4 13v5.5', layout: 'M4 4h16v16H4zM8 4v16M16 4v16', leaf: 'M12 20.5c-5-2-7-5.5-6.5-10.5 2.5-.3 4 .5 5 2 .5-3.5 2.5-6.5 6.5-8.5 2 5.5 1 13-5 17zM12 20.5c0-4 .7-7 2.5-10', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.3v.01', clock: 'M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 7.5V12l3 2', export: 'M12 14.5V4M8 7.5L12 3.7l4 3.8M7 11H5v9.5h14V11h-2', wrench: 'M14.5 4.5a4.7 4.7 0 00-4 6.5L4 17.5 6.5 20l6.5-6.5a4.7 4.7 0 006.5-4l-2.8 1.3-2.5-2.5z',
  select: 'M4 4h16v16H4zM8 12.3l2.8 2.7L16 9', heart: 'M12 20C6 15.5 3.5 12.3 3.5 9A4.3 4.3 0 0112 7.5 4.3 4.3 0 0120.5 9c0 3.3-2.5 6.5-8.5 11z', drop: 'M12 3.5c3.5 4.2 5.5 7.2 5.5 10.2a5.5 5.5 0 01-11 0c0-3 2-6 5.5-10.2z', frame: 'M3.5 3.5h17v17h-17zM6.5 6.5h11v11h-11z', page: 'M6 3.5h12v17H6zM9 8h6M9 11h6M9 14h4', grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', hand: 'M9 12V5.5a1.5 1.5 0 013 0V11M12 10V4.5a1.5 1.5 0 013 0V11M15 11V6.5a1.5 1.5 0 013 0V14c0 4-2.5 6.5-6 6.5-3 0-4.5-1.5-6-4.5l-1.7-3.3c-.7-1.5 1.2-2.6 2.2-1.3L9 14',
};
/** <Icon name="lamp" /> draws in the colour of the text. */
export const Icon = ({ name, size = 22, full = false, cls = '' }) => html`<svg class=${'ic ' + cls} width=${size} height=${size} viewBox="0 0 24 24" fill=${full ? 'currentColor' : 'none'} stroke="currentColor" stroke-width=${name === 'more' || name === 'grip' ? 2.6 : 1.35} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d=${P[name] || P.info} /></svg>`;
/** The mark: a sheet folded into eight leaves. */
export const Emblem = ({ size = 28 }) => html`<svg class="emblem" width=${size} height=${size} viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 9.5C13.3 7 9.3 6 4 6v17.5c5.3 0 9.3 1 12 3.5 2.7-2.5 6.7-3.5 12-3.5V6c-5.3 0-9.3 1-12 3.5zM16 9.5V27"/><path d="M7 10.3c2.6.2 4.7.8 6.3 1.9M7 14c2.6.2 4.7.8 6.3 1.9M7 17.7c2.6.2 4.7.8 6.3 1.9M25 10.3c-2.6.2-4.7.8-6.3 1.9M25 14c-2.6.2-4.7.8-6.3 1.9M25 17.7c-2.6.2-4.7.8-6.3 1.9" stroke-width="1"/></svg>`;
