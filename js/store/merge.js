/* How two versions of the same record become one. The account copy and backups both rely on these few rules:
 * the newer details win; the newer place in the text wins on its own; what only concerns one device stays there. */
const LOCAL = ['state', 'trouble', 'tries', 'madeOf', 'again'], PLACE = ['pos', 'at', 'frac', 'posT', 'peek'];

/** A document's record without what only concerns this device. */
export function shared(d) { const o = {}; for (const [k, v] of Object.entries(d)) if (v !== undefined && !LOCAL.includes(k)) o[k] = v; return o; }
/** The same words for the same content, whatever the order of the keys. */
export const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(e => e[1] !== undefined).sort((a, b) => a[0] < b[0] ? -1 : 1)) : x);
/** Whether b is newer than a. Equal times are decided by content, so that two devices never pass a thing back and forth. */
const newer = (a, b, key) => { const x = a[key] || 0, y = b[key] || 0; return y !== x ? y > x : false; };
/** The two halves of a record: its details, and the place in the text. */
export function halves(d) { const a = {}, p = {}; for (const [k, v] of Object.entries(shared(d))) if (PLACE.includes(k)) p[k] = v; else a[k] = v; return { t: d.t || 0, posT: d.posT || 0, d: stable(a), p: stable(p) }; }
export const whole = r => ({ ...JSON.parse(r.d || '{}'), ...JSON.parse(r.p || '{}') });

/** mine: the record on this device (or undefined). theirs: the one that arrived. Returns the record to keep. */
export function joinDocs(mine, theirs) {
  if (!mine) return shared(theirs); const M = halves(mine), T = halves(theirs), first = newer(M, T, 't') || (M.t === T.t && T.d > M.d) ? theirs : mine, second = first === mine ? theirs : mine, p = newer(M, T, 'posT') || (M.posT === T.posT && T.p > M.p) ? theirs : mine, out = shared(first);
  for (const k of PLACE) if (p[k] === undefined) delete out[k]; else out[k] = p[k];
  const opened = Math.max(first.openedAt || 0, second.openedAt || 0), added = Math.min(first.addedAt || Infinity, second.addedAt || Infinity); if (opened) out.openedAt = opened; if (added < Infinity) out.addedAt = added;
  for (const k of ['file', 'pics']) if (!out[k] && second[k] && !out.purged) out[k] = second[k];                       // where the account keeps the file is never forgotten by a device that did not know
  if (out.purged) for (const k of PLACE) delete out[k];                                                              // of what is gone for good, nothing remains
  for (const k of LOCAL) if (mine[k] !== undefined) out[k] = mine[k]; return out;
}
/** Order of keys does not matter; undefined counts as absent. */
export function alike(a, b) {
  if (Object.is(a, b)) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = Object.keys(a).filter(k => a[k] !== undefined), y = Object.keys(b).filter(k => b[k] !== undefined); return x.length === y.length && x.every(k => alike(a[k], b[k]));
}
