// Draws a whole recipe as one tall picture (easy to read in a text) and as a letter-size PDF (for email and printing).
// It only draws. app.js passes the recipe in already resized, and does the sending.
const ShareCard = (() => {
  const RED = '#c4161c', INK = '#2a1512', SOFT = '#725751', LINE = '#e8d8d0', PANEL = '#e2f2ef', MUST = '#f7cb4d';
  const SCRIPT = '"Oleo Script", Georgia, serif', SLAB = 'Besley, "Century Schoolbook", Georgia, serif', SANS = 'Jost, "Century Gothic", system-ui, sans-serif';
  // top is the red band, foot is the room kept at the bottom, u scales every size
  const PICTURE = {W: 1080, H: 0, m: 60, u: 1, cols: 1, photo: 760}, LETTER = {W: 1700, H: 2200, m: 130, u: 1.08, cols: 2, photo: 440};
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.textBaseline = 'alphabetic'; return [c, x]; };
  const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(b => { c.width = c.height = 0; b ? ok(b) : no(Error('draw')); }, 'image/jpeg', q)); // emptied at once, because phones allow little canvas memory
  const isHead = l => /^[^:]{2,60}:$/.test(l);

  function wrap(x, font, text, w) {
    x.font = font; const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (let word of para.split(/\s+/).filter(Boolean)) {
        if (line && x.measureText(line + ' ' + word).width > w) { out.push(line); line = ''; }
        while (x.measureText(word).width > w) { let n = word.length - 1; while (n > 1 && x.measureText(word.slice(0, n)).width > w) n--; out.push(word.slice(0, n)); word = word.slice(n); }
        line += (line ? ' ' : '') + word;
      }
      out.push(line);
    }
    return out;
  }

  // The recipe becomes a list of pieces, each {h, draw(x, y), keep}. keep means: don't start a new page right after this one.
  function pieces(x, r, F, photo) {
    const P = [], L = F.m, w = F.W - 2 * F.m, s = n => Math.round(n * F.u);
    const text = (t, left, y, font, color) => (c, top) => { c.font = font; c.fillStyle = color; c.fillText(t, left, top + y); };
    const gap = h => P.push({h: s(h), gap: true});
    const head = t => { gap(30); P.push({h: s(66), keep: true, draw: (c, y) => { text(t, L, s(40), `700 ${s(40)}px ${SLAB}`, RED)(c, y); c.fillStyle = RED; c.fillRect(L, y + s(56), w, 2); c.fillRect(L, y + s(61), w, 2); }}); P.push({h: s(16), gap: true, keep: true}); };

    for (const t of wrap(x, `700 ${s(74)}px ${SCRIPT}`, r.title, w)) P.push({h: s(80), keep: true, draw: text(t, L, s(62), `700 ${s(74)}px ${SCRIPT}`, RED)});
    if (r.facts) { gap(6); for (const t of wrap(x, `400 ${s(31)}px ${SANS}`, r.facts, w)) P.push({h: s(42), draw: text(t, L, s(31), `400 ${s(31)}px ${SANS}`, SOFT)}); }
    if (photo) {
      const k = Math.min(w / photo.width, F.photo / photo.height), pw = photo.width * k, ph = photo.height * k; gap(24);
      P.push({h: ph, draw: (c, y) => { const left = L + (w - pw) / 2; c.save(); c.beginPath(); c.roundRect ? c.roundRect(left, y, pw, ph, 14) : c.rect(left, y, pw, ph); c.clip(); c.drawImage(photo, left, y, pw, ph); c.restore(); }});
    }
    if (r.ingredients.length) {
      head('Ingredients');
      if (r.resized) { const f = `600 ${s(27)}px ${SANS}`, T = wrap(x, f, r.resized, w - s(40)), h = T.length * s(37) + s(26); P.push({h, draw: (c, y) => { c.fillStyle = MUST; c.fillRect(L, y, w, h); T.forEach((t, i) => text(t, L + s(20), s(40) + i * s(37), f, INK)(c, y)); }}); gap(10); }
      const cw = (w - (F.cols - 1) * s(56)) / F.cols, f = `400 ${s(33)}px ${SLAB}`; let row = [];
      const flush = () => {
        if (!row.length) return; const R = row, h = Math.max(...R.map(T => T.length)) * s(43) + s(20); row = [];
        P.push({h, draw: (c, y) => R.forEach((T, i) => { const left = L + i * (cw + s(56)); T.forEach((t, j) => text(t, left, s(41) + j * s(43), f, INK)(c, y)); c.fillStyle = LINE; c.fillRect(left, y + h - 2, cw, 2); })});
      };
      for (const l of r.ingredients) {
        if (isHead(l)) { flush(); gap(12); wrap(x, `700 ${s(33)}px ${SLAB}`, l, w).forEach(t => P.push({h: s(48), keep: true, draw: text(t, L, s(37), `700 ${s(33)}px ${SLAB}`, INK)})); continue; }
        row.push(wrap(x, f, l, cw)); if (row.length === F.cols) flush();
      }
      flush();
    }
    if (r.steps.length) {
      head('Steps'); let n = 0; const f = `400 ${s(33)}px ${SLAB}`, in_ = s(76), lh = s(46);
      for (const l of r.steps) {
        if (isHead(l)) { wrap(x, `700 ${s(33)}px ${SLAB}`, l, w).forEach(t => P.push({h: s(52), keep: true, draw: text(t, L, s(37), `700 ${s(33)}px ${SLAB}`, INK)})); continue; }
        const T = wrap(x, f, l, w - in_), num = String(++n);
        T.forEach((t, i) => P.push({h: lh, keep: i < T.length - 1 && (T.length < 12 || i < 1 || i === T.length - 2), draw: (c, y) => {
          if (!i) { const q = s(26); c.fillStyle = RED; c.beginPath(); c.arc(L + q, y + s(26), q, 0, 7); c.fill(); c.textAlign = 'center'; text(num, L + q, s(36), `700 ${s(28)}px ${SLAB}`, '#fff')(c, y); c.textAlign = 'left'; }
          text(t, L + in_, s(37), f, INK)(c, y);
        }}));
        gap(18);
      }
    }
    if (r.notes) {
      head('Notes'); const f = `400 ${s(31)}px ${SANS}`, T = wrap(x, f, r.notes, w - s(48)), pad = s(18);
      T.forEach((t, i) => { const a = i ? 0 : pad, b = i === T.length - 1 ? pad : 0, h = s(43) + a + b; P.push({h, draw: (c, y) => { c.fillStyle = PANEL; c.fillRect(L, y, w, h + (b ? 0 : 1)); text(t, L + s(24), a + s(32), f, INK)(c, y); }}); });
    }
    if (r.source) { gap(24); const f = `400 ${s(28)}px ${SANS}`; wrap(x, f, 'From ' + r.source, w).forEach(t => P.push({h: s(38), draw: text(t, L, s(28), f, SOFT)})); }
    return P;
  }

  // Red band with the checked edge at the top, a thin red outline, and a small line at the bottom
  function frame(x, F, H, foot) {
    const {W} = F, q = 24;
    x.fillStyle = '#fffefb'; x.fillRect(0, 0, W, H); x.fillStyle = RED; x.fillRect(0, 0, W, 3 * q); x.fillStyle = '#fff';
    for (let i = 0; i * q < W; i++) x.fillRect(i * q, (i % 2) * q, q, q);
    x.strokeStyle = RED; x.lineWidth = 2; x.strokeRect(1, 1, W - 2, H - 2);
    x.font = `700 32px ${SCRIPT}`; x.fillStyle = RED; x.fillText('Recipe Box', F.m, H - 34);
    if (foot) { x.font = `400 26px ${SANS}`; x.fillStyle = SOFT; x.textAlign = 'right'; x.fillText(foot, W - F.m, H - 34); x.textAlign = 'left'; }
  }
  const TOP = 116, FOOT = 96;

  async function picture(r, photo) {
    const F = PICTURE, P = pieces(canvas(1, 1)[1], r, F, photo), H = Math.ceil(TOP + P.reduce((n, p) => n + p.h, 0) + FOOT);
    const k = Math.min(1, 16e6 / (F.W * H), 16000 / H), [c, x] = canvas(Math.round(F.W * k), Math.round(H * k)); // iPhones refuse canvases over about 16 million dots
    x.scale(k, k); frame(x, F, H); let y = TOP; for (const p of P) { p.draw?.(x, y); y += p.h; }
    return jpeg(c, .88);
  }

  async function pages(r, photo) {
    const F = LETTER, P = pieces(canvas(1, 1)[1], r, F, photo), max = F.H - FOOT, G = [[]]; let y = TOP;
    for (let i = 0; i < P.length;) { // move pieces that belong together as one
      let j = i; while (P[j].keep && j < P.length - 1) j++;
      const set = P.slice(i, j + 1), h = set.reduce((n, p) => n + p.h, 0); i = j + 1;
      if (y + h > max && y > TOP) { G.push([]); y = TOP; }
      for (const p of set) { if (p.gap && y === TOP) continue; if (y + p.h > max && y > TOP) { G.push([]); y = TOP; } if (p.draw) G.at(-1).push([p, y]); y += p.h; }
    }
    const L = G.filter(g => g.length), out = [];
    for (const [i, g] of L.entries()) { const [c, x] = canvas(F.W, F.H); frame(x, F, F.H, L.length > 1 ? `${i ? r.title.slice(0, 60) + ' · ' : ''}Page ${i + 1} of ${L.length}` : ''); g.forEach(([p, y]) => p.draw(x, y)); out.push(await jpeg(c, .85)); }
    return out;
  }

  async function pdf(r, photo) { // a small PDF writer: one full-page picture on each letter page
    const J = await pages(r, photo), parts = [], at = []; let n = 0;
    const add = b => { parts.push(b); n += b.size ?? b.length; }, obj = (i, head, data) => { at[i] = n; add(`${i} 0 obj\n${head}\n`); if (data) { add('stream\n'); add(data); add('\nendstream\n'); } add('endobj\n'); };
    const name = '<FEFF' + [...Array(r.title.length)].map((_, i) => r.title.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
    add('%PDF-1.4\n'); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${J.length}/Kids[${J.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`); obj(3, `<</Title ${name}>>`);
    J.forEach((b, i) => {
      const o = 4 + i * 3, draw = 'q 612 0 0 792 0 0 cm /P Do Q';
      obj(o, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</XObject<</P ${o + 1} 0 R>>>>/Contents ${o + 2} 0 R>>`);
      obj(o + 1, `<</Type/XObject/Subtype/Image/Width ${LETTER.W}/Height ${LETTER.H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.size}>>`, b);
      obj(o + 2, `<</Length ${draw.length}>>`, draw);
    });
    const x = n; add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${at.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`);
    return new Blob(parts, {type: 'application/pdf'});
  }

  // r: {title, facts, resized, ingredients, steps, notes, source}. photo: a Blob, or null.
  async function make(r, photo) {
    await Promise.allSettled([`700 40px ${SCRIPT}`, `400 40px ${SLAB}`, `700 40px ${SLAB}`, `400 40px ${SANS}`, `600 40px ${SANS}`].map(f => document.fonts.load(f)));
    let im = null, url = '';
    if (photo) try { url = URL.createObjectURL(photo); im = new Image(); im.src = url; await im.decode(); } catch { im = null; }
    try {
      const name = r.title.replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N} '&()-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Recipe';
      return {picture: new File([await picture(r, im)], name + '.jpg', {type: 'image/jpeg'}), pdf: new File([await pdf(r, im)], name + '.pdf', {type: 'application/pdf'})};
    } finally { if (url) URL.revokeObjectURL(url); }
  }
  return {make};
})();
