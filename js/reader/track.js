/* Counts reading time honestly: only while the page is visible and there has been a sign of life in the last two minutes;
 * and words only as fast as a person can read them, so that leafing through a book does not count as reading it. */
import { logReading } from '../store/sessions.js';

const TICK = 5, IDLE = 120, FASTEST = 9;        // seconds, seconds, words per second

export class Tracker {
  constructor(doc, charsPerWord) {
    this.doc = doc; this.cpw = charsPerWord; this.secs = 0; this.words = 0; this.alive = performance.now(); this.at = null; this.dwell = 0; this.total = 0;
    this.wake = () => { this.alive = performance.now(); }; for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(e, this.wake, { passive: true, capture: true });
    this.timer = setInterval(() => { if (document.hidden || performance.now() - this.alive > IDLE * 1000) return; this.secs += TICK; this.dwell += TICK; this.total += TICK; if (this.secs >= 30) this.flush(); }, TICK * 1000);
    this.hide = () => { if (document.hidden) this.flush(); }; document.addEventListener('visibilitychange', this.hide);
  }
  /** Call when the page has come to rest. at: first visible character; seen: characters on the screen. */
  rest(at, seen) { this.alive = performance.now(); if (this.at !== null) { const d = at - this.at; if (d > 0 && d < Math.max(2500, seen * 2.2)) this.words += Math.min(d / this.cpw, (this.dwell + 1) * FASTEST); } this.at = at; this.seen = seen; this.dwell = 0; }
  /** Words read and not yet written down, with what may have been read of the present page. */
  get unlogged() { return this.words + (this.seen ? Math.min(this.seen / this.cpw, this.dwell * FASTEST * .4) : 0); }
  /** The last page counts when it has been stayed on long enough. */
  flush(last) { if (last && this.seen) this.words += Math.min(this.seen / this.cpw, this.dwell * FASTEST * .4); const s = this.secs, w = Math.round(this.words); if (s < 5 && !w) return; this.secs = 0; this.words = 0; if (s) logReading(this.doc, s, w).catch(e => console.warn('Reading time not saved', e)); }
  stop(last) { this.flush(last); clearInterval(this.timer); document.removeEventListener('visibilitychange', this.hide); for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) removeEventListener(e, this.wake, { capture: true }); }
}
