/* Small versions of pictures, for covers. */
export async function thumbnail(blob, width, type = 'image/webp') {
  const url = URL.createObjectURL(blob), img = new Image(); img.decoding = 'async';
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('unreadable picture')); img.src = url; });
    const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 900, k = Math.min(1, width / w0), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    const out = await new Promise(ok => c.toBlob(ok, type, 0.84)) || await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86)); return { blob: out || blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}
