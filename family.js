// The family copy: recipes come from recipes.json, and the planner, groceries and favorites stay on this device.
// Loaded before app.js, which talks to it the same way it talks to storage on claude.ai.
const Family = (() => {
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem('rbf-' + k)) ?? d; } catch { return d; } };
  const keep = (k, v) => localStorage.setItem('rbf-' + k, JSON.stringify(v)); // throws when storage is blocked, and app.js says it didn't save
  const watch = {}, tell = c => (watch[c] || []).forEach(f => f());
  const mine = c => ({ // plan and groceries: {id: data}
    onSnapshot(cb) { const f = () => cb({metadata: {fromCache: false}, docs: Object.entries(load(c, {})).map(([id, d]) => ({id, data: () => d}))}); (watch[c] ||= []).push(f); queueMicrotask(f); }
  });
  let book = [];
  const recipes = {
    onSnapshot(cb, no) {
      const f = () => { const fav = load('favs', []); cb({metadata: {fromCache: false}, docs: book.map(({id, ...d}) => ({id, data: () => ({...d, fav: fav.includes(id)})}))}); };
      fetch('recipes.json', {cache: 'no-cache'}).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(v => { book = v.recipes; (watch.favs ||= []).push(f); f(); }).catch(no);
    }
  };
  const db = {
    collection: c => c === 'recipes' ? recipes : mine(c),
    doc(path) {
      const [c, id] = path.split('/');
      return {
        onSnapshot(cb) { const f = () => cb({data: () => load(c, null)}); (watch[c] ||= []).push(f); queueMicrotask(f); },
        async set(v) {
          if (c === 'settings') return keep(c, v);
          if (c === 'recipes') return keep('favs', [...load('favs', []).filter(x => x !== id), ...(v.fav ? [id] : [])]);
          keep(c, {...load(c, {}), [id]: v});
        },
        async delete() { if (c === 'recipes') return; const all = load(c, {}); delete all[id]; keep(c, all); }
      };
    }
  };
  addEventListener('storage', e => { if (e.key?.startsWith('rbf-')) tell(e.key.slice(4)); }); // another tab changed something
  window.claude = {use: n => Promise.resolve(n === 'db' ? db : null)};

  // ---------- sending to Ryan ----------
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(Error('read')); r.readAsDataURL(f); });
  const SAY = {size: 'That won’t fit through my kitchen door, hon. It’s too big for #TheBox, so try fewer or smaller files.', files: '#TheBox won’t take one of those files, hon. Photos, PDFs, Word and text files work.', busy: '#TheBox is buried in recipes today, hon. That one didn’t go through, so try again tomorrow.'};
  const sent = () => { const L = load('sent', []); return Array.isArray(L) ? L.filter(x => x && Date.now() - x.at < 14 * 864e5) : []; }; // what this device sent in the last two weeks
  async function send(s, files = []) { // the same id is used for every try, so a retry never arrives twice
    const to = window.RECIPE_BOX?.sendTo; if (!to) throw Error('Boss’s orders, hon. #TheBox isn’t taking recipes yet.');
    if (files.reduce((n, f) => n + f.size, 0) > 25e6) throw Error(SAY.size);
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 120000); let r;
    try {
      const body = JSON.stringify({...s, files: await Promise.all(files.map(async f => ({type: f.type, data: await b64(f)})))});
      const go = async () => (await fetch(to, {method: 'POST', body, signal: stop.signal})).json(); // sent as plain text, which Google's script service accepts from other sites
      r = await go().catch(async e => { if (stop.signal.aborted) throw e; await new Promise(k => setTimeout(k, 1500)); return go(); }); // it may have arrived with only the answer lost, so ask once more
    } catch { throw Error('I can’t tell if that made it to #TheBox, hon. Check your connection and press Send again. It won’t arrive twice.'); } finally { clearTimeout(t); }
    if (!r.ok) throw Error(SAY[r.error] || 'That one didn’t make it to #TheBox, hon. Try again in a minute.');
    if (s.from) try { keep('name', s.from); } catch {}
    try { keep('sent', [{title: s.title || 'Recipe', link: s.link || '', at: Date.now()}, ...sent()].slice(0, 30)); } catch {}
  }
  // ---------- what's in the fridge ----------
  // Shown only once the script says its Gemini key works. The last answer is remembered so the button doesn't pop in late.
  const FRIDGE = {off: 'I can’t look at photos right now, hon. Type your ingredients instead.', fridgefull: 'My eyes are shot, hon. That’s all the photos for today. Type your ingredients, or try again tomorrow.', fridgebusy: 'One at a time, hon! Too many photos at once. Wait a minute and try again, or type your ingredients.', files: 'I can’t make out that photo, hon. Try another one.', size: 'That photo’s too big for my counter, hon. Try another one.'};
  const setFridge = on => { try { keep('fridge', on); } catch {} fam.fridgeOn = on; };
  async function checkFridge() {
    const to = window.RECIPE_BOX?.sendTo; if (!to) return setFridge(false);
    try { const r = await fetch(to + '?ask=fridge'), v = await r.json().catch(() => ({})); if (r.ok) setFridge(v.fridge === true); } catch {} // offline: keep the last answer
  }
  async function fridge(photos) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000); let r;
    try {
      const body = JSON.stringify({kind: 'fridge', files: await Promise.all(photos.map(async f => ({type: 'image/jpeg', data: await b64(f)})))});
      r = await (await fetch(window.RECIPE_BOX.sendTo, {method: 'POST', body, signal: stop.signal})).json();
    } catch { throw Error('That didn’t go through, hon. Check your connection and try again, or type your ingredients.'); } finally { clearTimeout(t); }
    if (r.ok) return (Array.isArray(r.items) ? r.items : []).filter(x => typeof x === 'string');
    if (r.error === 'off') setFridge(false);
    throw Error(FRIDGE[r.error] || 'I couldn’t read the photo this time, hon. Try again, or type your ingredients.');
  }
  const fam = {fridge, checkFridge, fridgeOn: load('fridge', false) === true, send, newId, name: () => load('name', ''), sent};
  return fam;
})();
