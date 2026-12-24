/* Tells the other tabs, and the account mirror, that a record changed. */
const listeners = new Set(); let channel = null;
try { channel = new BroadcastChannel('octavo'); channel.onmessage = ({ data }) => { for (const f of listeners) f(data, true); }; } catch { /* one tab only */ }

/** f({ store, key }, fromOtherTab) */
export const listen = f => { listeners.add(f); return () => listeners.delete(f); };
export function tell(store, key) { const m = { store, key }; for (const f of listeners) f(m, false); try { channel && channel.postMessage(m); } catch { /* closed */ } }
