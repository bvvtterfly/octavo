/* Runs the layout analysis away from the interface, so a long book never freezes the page. */
import { analyse } from './index.js';

onmessage = ({ data }) => {
  try { postMessage({ book: analyse(data.raws, data.fonts, data.info) }); }
  catch (e) { postMessage({ error: String((e && e.stack) || e) }); }
};
