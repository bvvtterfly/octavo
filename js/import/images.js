/* Picture sizes read from file headers, so the page can keep room for them before they load. */
export const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp' };

export function sniffImage(b, name = '') {
  const u16 = i => b[i] << 8 | b[i + 1], u32 = i => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0, l16 = i => b[i] | b[i + 1] << 8, l24 = i => b[i] | b[i + 1] << 8 | b[i + 2] << 16, tag = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length < 12) return null;
  if (b[0] === 0x89 && tag(1, 'PNG')) return { type: TYPES.png, w: u32(16), h: u32(20) };
  if (tag(0, 'GIF8')) return { type: TYPES.gif, w: l16(6), h: l16(8) };
  if (tag(0, 'BM')) return { type: TYPES.bmp, w: l16(18), h: l16(22) };
  if (tag(0, 'RIFF') && tag(8, 'WEBP')) {
    if (tag(12, 'VP8X')) return { type: TYPES.webp, w: l24(24) + 1, h: l24(27) + 1 };
    if (tag(12, 'VP8L')) { const v = (b[21] | b[22] << 8 | b[23] << 16 | b[24] << 24) >>> 0; return { type: TYPES.webp, w: (v & 0x3fff) + 1, h: (v >> 14 & 0x3fff) + 1 }; }
    return { type: TYPES.webp, w: l16(26) & 0x3fff, h: l16(28) & 0x3fff };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2, turned = false;
    while (i < b.length - 9) {
      if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m === 0xff) { i++; continue; }
      if (m === 0xe1 && tag(i + 4, 'Exif')) turned = exifTurned(b, i + 10);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { const w = u16(i + 7), h = u16(i + 5); return { type: TYPES.jpg, w: turned ? h : w, h: turned ? w : h }; }
      i += m >= 0xd0 && m <= 0xd9 ? 2 : 2 + u16(i + 2);
    }
    return { type: TYPES.jpg, w: 0, h: 0 };
  }
  if (tag(4, 'ftypavif') || tag(4, 'ftypavis')) return { type: TYPES.avif, w: 0, h: 0 };
  const head = new TextDecoder().decode(b.subarray(0, 4000));
  if (/<svg[\s>]/i.test(head)) {
    const at = n => { const m = new RegExp(`<svg[^>]*\\s${n}\\s*=\\s*["']\\s*([^"']+)`, 'i').exec(head); return m ? m[1] : ''; }, v = at('viewBox').split(/[\s,]+/).map(Number), n = s => /^[\d.]+(px|pt)?$/.test(s.trim()) ? parseFloat(s) : 0;
    return { type: TYPES.svg, w: Math.round(n(at('width')) || v[2] || 0), h: Math.round(n(at('height')) || v[3] || 0) };
  }
  const e = (/\.(\w+)$/.exec(name) || [])[1]; return e && TYPES[e.toLowerCase()] ? { type: TYPES[e.toLowerCase()], w: 0, h: 0 } : null;
}
function exifTurned(b, t) {
  const le = b[t] === 0x49, r16 = i => le ? b[i] | b[i + 1] << 8 : b[i] << 8 | b[i + 1], r32 = i => le ? r16(i) | r16(i + 2) << 16 : r16(i) << 16 | r16(i + 2);
  try { const d = t + r32(t + 4), n = r16(d); for (let k = 0; k < Math.min(n, 60); k++) if (r16(d + 2 + k * 12) === 0x112) return r16(d + 2 + k * 12 + 8) >= 5; } catch { /* damaged header */ }
  return false;
}
