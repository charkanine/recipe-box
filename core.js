// Pure logic: quantities, grocery parsing, and turning text into recipes. No page access except DOMParser.
const Core = (() => {
  const FR = {'¼':.25,'½':.5,'¾':.75,'⅓':1/3,'⅔':2/3,'⅛':.125,'⅜':.375,'⅝':.625,'⅞':.875,'⅙':1/6,'⅚':5/6};
  const G = '[' + Object.keys(FR).join('') + ']';
  const NUM = `(?:\\d+[\\s-]+\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*${G}|\\d+\\s*[/⁄]\\s*\\d+|\\d*\\.\\d+|\\d+|${G})`;
  const QTY = new RegExp(`^\\s*(${NUM})(?:\\s*(?:-|–|—|to)\\s*(${NUM}))?(?![\\d/])`, 'i');
  function toNum(s) {
    s = s.trim().replace('⁄', '/');
    let m;
    if (m = s.match(/^(\d+)[\s-]+(\d+)\s*\/\s*(\d+)$/)) return +m[1] + m[2] / m[3];
    if (m = s.match(/^(\d+)\s*\/\s*(\d+)$/)) return m[1] / m[2];
    if (m = s.match(/^(\d*)\s*(\D)$/)) return (+m[1] || 0) + (FR[m[2]] || 0);
    return parseFloat(s);
  }
  function fmt(n) {
    if (!isFinite(n)) return '';
    if (n > 0 && n < .05) return String(+n.toPrecision(1));
    const w = Math.floor(n + .02), r = n - w;
    if (r < .02) return String(w);
    for (const [g, v] of Object.entries(FR)) if (Math.abs(r - v) < .02) return (w || '') + g;
    return String(+n.toFixed(2));
  }
  const UNITS = {cup:'cups?|c',tbsp:'tablespoons?|tbsps?|tbs',tsp:'teaspoons?|tsps?',oz:'ounces?|oz','fl oz':'fluid ounces?|fl\\.? oz',lb:'pounds?|lbs?',g:'grams?|g',kg:'kilograms?|kgs?',ml:'milliliters?|millilitres?|ml',l:'liters?|litres?|l',quart:'quarts?|qts?',pint:'pints?|pts?',clove:'cloves?',can:'cans?',package:'packages?|packets?|pkgs?',stick:'sticks?',bunch:'bunch(?:es)?',slice:'slices?',pinch:'pinch(?:es)?',dash:'dash(?:es)?',jar:'jars?',head:'heads?',sprig:'sprigs?'};
  const URE = Object.entries(UNITS).map(([u, r]) => [u, new RegExp(`^(?:${r})\\.?(?=\\s|$)`, 'i')]);
  // Turn awkward resized amounts into ones a measuring spoon can do: 0.06 cup becomes 1 tablespoon, 8 tablespoons becomes ½ cup
  const nice = n => !/\./.test(fmt(n)), VOL = {cup: 48, tbsp: 3, tsp: 1};
  const WORDU = {tbsp: ['tablespoon', 'tablespoons', 'tbsp'], tsp: ['teaspoon', 'teaspoons', 'tsp'], cup: ['cup', 'cups', 'cup'], oz: ['ounce', 'ounces', 'oz']};
  function kitchen(a, b, rest) {
    const m = rest.match(/^\s*(cups?|c|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|pounds?|lbs?)\b\.?(?=\s)(?!\s*\()/i); if (!m) return null;
    const w = m[1].toLowerCase(), u = w[0] === 'c' ? 'cup' : /^(tab|tb)/.test(w) ? 'tbsp' : w[0] === 't' ? 'tsp' : 'lb', top = b ?? a, tail = rest.slice(m[0].length);
    if (/\b(?:plus|and)\s+[\d¼½¾⅓⅔⅛]|\+\s*\d|\(\s*(?:about\s+|or\s+)?[\d¼½¾⅓⅔⅛]/i.test(tail)) return null; // has a second amount to keep in step
    const out = (to, x, y, snap) => { const f = v => fmt(snap ? Math.max(snap, Math.round(v / snap) * snap) : v), W = WORDU[to]; return f(x) + (y != null ? '–' + f(y) : '') + ' ' + (/^(cups?|c|tab|tea|pou)/.test(w) ? ((y ?? x) > 1.01 ? W[1] : W[0]) : W[2]) + tail; };
    const ok = nice(a) && (b == null || nice(b)), t = v => v == null ? null : v * VOL[u];
    if (u === 'lb') return ok ? null : top < 1 ? out('oz', a * 16, b == null ? null : b * 16, .5) : null;
    const A = t(a), B = t(b), T = t(top);
    if (u === 'cup') { const q = v => [.25, 1 / 3, .5, 2 / 3, .75].some(x => Math.abs(v - x) < .02); if (top >= 1 ? ok : q(a) && (b == null || q(b))) return null; return top >= 1 ? out('cup', a, b, .25) : T < 3 ? out('tsp', A, B, .5) : out('tbsp', A / 3, B == null ? null : B / 3, .5); }
    if (u === 'tbsp') { const c = top / 16; if (top >= 4 && b == null && [0, .25, 1 / 3, .5, 2 / 3, .75].some(x => Math.abs(c % 1 - x) < .01)) return out('cup', c, null); if (top < 1 && b == null) return out('tsp', A, null, .25); return ok ? null : out('tbsp', a, b, .5); }
    if (T >= 3 && b == null && Math.abs(T / 1.5 % 1) < .01) return T >= 12 && Math.abs(T / 12 % 1) < .01 ? out('cup', T / 48, null) : out('tbsp', T / 3, null);
    if (top < .1) return '1 pinch ' + tail.trim().replace(/^of\s+/, '');
    return ok ? null : out('tsp', a, b, top < .2 ? .125 : .25);
  }
  // Resize every amount in an ingredient line. "1 (14 oz) can" keeps its can size; "1 cup (240 ml)" resizes both.
  const ANYU = `(?:${Object.values(UNITS).join('|')})\\.?(?=[\\s),]|$)`;
  const SING = Object.fromEntries(Object.entries({cup:'cups',tablespoon:'tablespoons',teaspoon:'teaspoons',ounce:'ounces',pound:'pounds',clove:'cloves',can:'cans',package:'packages',packet:'packets',stick:'sticks',slice:'slices',jar:'jars',head:'heads',sprig:'sprigs',quart:'quarts',pint:'pints',bunch:'bunches',egg:'eggs',bottle:'bottles',bag:'bags',box:'boxes',container:'containers',onion:'onions'}).flatMap(([a, b]) => [[a, [a, b]], [b, [a, b]]]));
  function scale(line, k) {
    if (k === 1) return line;
    const RNG = `(${NUM})(?:(\\s*(?:-|–|—|to)\\s*)(${NUM}))?`, both = (a, b) => fmt(toNum(a) * k) + (b ? '–' + fmt(toNum(b) * k) : '');
    const lead = line.match(/^[\s•*–☐□▢-]*/)[0]; let s = line.slice(lead.length);
    const m = s.match(QTY);
    if (!m) return lead + s.replace(new RegExp(`(^|[\\s,(:])${RNG}(?=\\s*-?${ANYU})|(\\bof\\s+)${RNG}(?=\\s)`, 'i'), (_, p, a, x, b, o, c, y, d) => a ? p + both(a, b) : o + both(c, d));
    const n = toNum(m[2] || m[1]) * k; let rest = s.slice(m[0].length);
    // Less than one whole roast or bird: keep one, and shrink its weight instead
    if (n < 1 && toNum(m[1]) === 1 && !m[2] && /^[^(]*\((?:about )?[^)]*\b(?:lbs?|pounds?)\b/i.test(rest) && !/^\s*(?:\([^)]*\)\s*)?(?:can|jar|bag|bottle|box|package|packet|container|cup)s?\b/i.test(rest)) return lead + '1' + rest.replace(new RegExp(`(\\(\\s*(?:about\\s+)?)${RNG}(?=[\\s-]*(?:lbs?|pounds?)\\b)`, 'i'), (_, p, a, x, b) => { const f = v => fmt(Math.max(.25, Math.round(toNum(v) * k * 4) / 4)); return p + f(a) + (b ? '–' + f(b) : ''); });
    const kit = kitchen(toNum(m[1]) * k, m[2] ? toNum(m[2]) * k : null, rest); if (kit) return lead + kit;
    rest = rest.replace(/^(\s+(?:\([^)]*\)\s*)?(?:large |small |medium )?)([a-z]+)\b/i, (x, sp, w) => { const f = SING[w.toLowerCase()]; return f ? sp + (n > 1 ? f[1] : f[0]) : x; });
    // A weight after a container, or after one whole item, is the size of each: 2 cans (14 oz), not (28 oz)
    const each = /^\s+(?:can|jar|bag|bottle|box|package|packet|container)s?\s*\(/i.test(rest) || (toNum(m[1]) === 1 && !m[2] && !new RegExp(`^\\s*-?${ANYU}`, 'i').test(rest) && /^[^(]*\((?!about)[^)]*\b(?:lbs?|pounds?|oz|ounces?)\b/i.test(rest));
    if (!each && !/^\s*\(/.test(rest)) rest = rest.replace(new RegExp(`(\\(\\s*(?:about\\s+|approx\\.?\\s+|or\\s+)?)${RNG}(?=\\s*${ANYU})`, 'i'), (_, p, a, x, b) => p + both(a, b));
    rest = rest.replace(new RegExp(`(\\b(?:plus|and)\\s+|\\+\\s*)${RNG}(?=\\s*${ANYU})`, 'gi'), (_, p, a, x, b) => p + both(a, b));
    return lead + both(m[1], m[2]) + rest;
  }
  const serves = t => { const m = String(t || '').match(new RegExp(NUM)); return m ? toNum(m[0]) || 0 : 0; };
  const PL = {cup:'cups',clove:'cloves',can:'cans',package:'packages',stick:'sticks',bunch:'bunches',slice:'slices',pinch:'pinches',jar:'jars',head:'heads',sprig:'sprigs',quart:'quarts',pint:'pints',dash:'dashes'};
  function item(line) {
    let s = line.replace(/^[\s•\-*–☐□▢\[\]]+(?=\S)/, '').trim(), qty = null, unit = '';
    const m = s.match(QTY);
    if (m) { qty = toNum(m[2] || m[1]); s = s.slice(m[0].length).trim(); }
    let size = '';
    const p = s.match(/^\(([^)]*)\)\s*/); if (p) { size = p[1]; s = s.slice(p[0].length); }
    if (qty != null) s = s.replace(/^(?:extra-)?(?:large|medium|small)\s+(?=cloves?\b)/i, '');
    if (qty != null) for (const [u, r] of URE) { const x = s.match(r); if (x) { unit = u; s = s.slice(x[0].length).trim(); break; } }
    s = s.replace(/\([^)]*\)/g, '').replace(/^(?:(?:boneless|skinless|bone-in|skin-on|cooked|uncooked|peeled|large|lean|chilled)\b,?\s*(?:and\s+)?)*(?:boneless|skinless|bone-in|skin-on|cooked|uncooked|peeled|chilled),\s*(?=[a-z])/i, x => x.replace(/,/g, ' ')).replace(/,.*$/, '').replace(/^of\s+/i, '').replace(/\s*\b(to taste|for serving|for garnish|optional|divided)\b.*$/i, '').replace(/\s+/g, ' ').trim();
    return {name: s || line.trim(), qty, unit, size};
  }
  // Add two shopping amounts, across teaspoons, tablespoons and cups or ounces and pounds
  function sum(g, i) {
    if ((g.size || '') !== (i.size || '') || (g.qty == null) !== (i.qty == null)) return null;
    if ((g.unit || '') === (i.unit || '')) return {qty: g.qty == null ? null : g.qty + i.qty, unit: g.unit || ''};
    if (g.qty == null) return null;
    for (const F of [{tsp: 1, tbsp: 3, cup: 48}, {oz: 1, lb: 16}]) if (F[g.unit] && F[i.unit]) { const t = g.qty * F[g.unit] + i.qty * F[i.unit], us = Object.keys(F).reverse(); const u = us.find(x => t / F[x] >= (x === 'cup' ? .24 : 1) && nice(t / F[x])) || us.find(x => t / F[x] >= 1) || us[us.length - 1]; return {qty: t / F[u], unit: u}; }
    return null;
  }
  const show = i => [i.qty != null ? fmt(i.qty) : '', i.size ? `(${i.size})` : '', i.unit ? (i.qty > 1 && PL[i.unit] || i.unit) : '', i.name].filter(Boolean).join(' ');
  const key = i => i.name.toLowerCase().replace(/\b(fresh|freshly|large|small|medium|chopped|diced|minced|sliced|grated|shredded|ground(?= black pepper)|finely|unsalted|kosher)\b/g, '').replace(/oes\b/g, 'o').replace(/ies\b/g, 'y').replace(/([^s])s\b/g, '$1').replace(/\s+/g, ' ').trim() || i.name.toLowerCase();

  const AISLES = ['Produce','Meat and seafood','Dairy and eggs','Bakery','Pantry','Spices and baking','Frozen','Drinks','Household','Other'];
  const WORDS = {
    'Produce':'green pepper yellow pepper orange pepper bok choy tofu cilantro lemongrass parsnip shallots chilies chiles chile pea shoots sprouts snow pea snap pea yam yams calabaza yuca plantain malanga greens spring greens dill carrots microgreens radicchio endive pomegranate fresh herbs vegetables sweet onion habanero coleslaw mix apple avocado banana basil bean sprouts beet bell pepper berries blackberry blueberry broccoli brussels cabbage carrot cauliflower celery cherry chive cilantro corn cucumber dill eggplant fennel garlic ginger grape green bean green onion herb jalapeno jalapeño kale leek lemon lettuce lime mango melon mint mushroom onion orange parsley peach pear pineapple potato pumpkin radish raspberry romaine rosemary sage salad scallion serrano shallot spinach squash strawberry thyme tomato watermelon zucchini arugula asparagus cranberry poblano plum sweet potato chile pepper',
    'Meat and seafood':'haddock mahi bass trout halibut catfish kielbasa smokies salami chuck ground meat meat london broil hocks hock shank rib roast frankfurter bacon beef brisket chicken chorizo clam cod crab duck fish ham lamb lobster meatball pepperoni pork prosciutto ribs salmon sausage scallop shrimp steak tilapia tuna steak turkey veal hot dog',
    'Dairy and eggs':'provolone gouda swiss queso pecorino colby velveeta kefir half-n-half half half canned biscuits crescent dough dinner rolls crescent monterey tzatziki brie gruyère boursin mascarpone ghee butter buttermilk cheddar cheese cream cream cheese creme egg feta half-and-half half and half margarine milk mozzarella parmesan ricotta sour cream yogurt yoghurt whipping gruyere',
    'Bakery':'ciabatta texas toast croutons sourdough sandwich thins bagel baguette bread bun brioche croissant english muffin naan pita roll tortilla hoagie',
    'Pantry':'marinara pasta sauce linguine fettuccine ziti rotini orzo gnocchi lasagna noodles ramen udon rotel taco shells balsamic glaze gravy mix gravy ranch mix ranch dressing mix dressing mix dressing vinaigrette ranch barbecue sauce bbq sauce bbq adobo sriracha chili sauce chilli sauce chili garlic sauce garlic sauce sweet chili hoisin teriyaki au jus relish horseradish preserves marmalade hummus seaweed nori bouillon soup soup mix onion soup mix artichoke heart bulgur polenta grits farro barley mexicorn canned corn green chiles diced green chiles green chilies pimento pimiento pepperoncini peperoncini oreo gingersnap graham cracker doritos fritos chips tortilla chips saltines wafers granola hemp hearts chia seeds chia dates apricots tapioca nutella hazelnut sun-dried pinto bean kidney bean navy bean white bean cannellini split pea coconut aminos anchovy paste tomatoes with sauce buffalo sauce miso mirin harissa curry paste ají panca paste kitchen bouquet liquid smoke cooking spray avocado oil pesto alfredo sauce salad dressing crushed pineapple pineapple tidbits pineapple chunks grape jelly cereal cornflakes corn flakes pistachio sunflower kernels sunflower seeds pumpkin seeds stuffing mix egg noodles cocktail sauce tartar sauce beans black bean broth stock chicken broth chicken stock beef broth beef stock vegetable broth canned tomato tomato paste tomato sauce crushed tomato diced tomato chickpea coconut milk couscous cracker honey hot sauce ketchup lentil maple syrup mayonnaise mayo mustard noodle nut almond walnut pecan cashew peanut peanut butter oat oil olive oil olive pasta spaghetti penne macaroni pickle quinoa raisin rice salsa soy sauce fish sauce oyster sauce tuna vinegar worcestershire breadcrumb bread crumb panko cereal jam jelly lemon juice pumpkin puree cream of chicken cream of mushroom enchilada sauce sesame oil tahini caper',
    'Spices and baking':'sesame seed poppy seed celery seed mustard seed mustard powder dry mustard ground mustard fennel seed chili flakes chilli powder chipotle powder red-pepper flakes peppercorn star anise saffron cardamom old bay tajín tajin msg rub taco seasoning everglades cacao cake mix cornbread mix muffin mix pudding mix pudding cornmeal starch corn starch agave molasses corn syrup sweetener swerve monk fruit coconut shredded coconut caramel sauce butterscotch sauce caramel pie crust pie dough extract dried thyme dried oregano dried basil dried parsley dried dill dried rosemary dried sage dried herbs dried herb herbes de provence pickling spice condensed milk evaporated milk milk powder food coloring candy toffee vanilla wafer marjoram garam masala smoked paprika bicarbonate baking powder baking soda bay leaf bay leaves black pepper white pepper cayenne chili powder chocolate chip chocolate cinnamon clove ground clove cocoa coriander cornstarch cream of tartar cumin curry extract flour garlic powder ground ginger italian seasoning nutmeg onion powder oregano paprika pepper pepper flake powdered sugar red pepper flake salt seasoning sprinkle sugar brown sugar turmeric vanilla yeast shortening gelatin allspice marshmallow',
    'Frozen':'hash browns hash brown cool whip whipped topping tater tots frozen ice cream ice puff pastry phyllo popsicle frozen peas pea',
    'Drinks':'bourbon whiskey rum brandy tequila vodka sherry kahlua kahlúa limoncello liqueur cola root beer dr pepper guinness espresso apple juice pineapple juice apple cider champagne prosecco vermouth beer coffee juice orange juice soda sparkling tea water wine lemonade',
    'Household':'foil napkin paper towel parchment plastic wrap soap sponge trash bag toilet paper detergent ziploc'};
  // multi-word terms are listed here so the split below keeps them whole
  const PHR = 'green pepper,yellow pepper,orange pepper,tomatoes with sauce,ranch dressing mix,chili garlic sauce,diced green chiles,butterscotch sauce,herbes de provence,crushed pineapple,pineapple tidbits,sunflower kernels,red-pepper flakes,pineapple chunks,shredded coconut,canned biscuits,lasagna noodles,artichoke heart,ají panca paste,kitchen bouquet,sunflower seeds,chipotle powder,evaporated milk,whipped topping,pineapple juice,crescent dough,sandwich thins,balsamic glaze,barbecue sauce,onion soup mix,graham cracker,tortilla chips,coconut aminos,salad dressing,cocktail sauce,mustard powder,ground mustard,taco seasoning,dried rosemary,pickling spice,condensed milk,smoked paprika,green chilies,anchovy paste,buffalo sauce,cooking spray,alfredo sauce,pumpkin seeds,chilli powder,cornbread mix,caramel sauce,dried oregano,dried parsley,food coloring,vanilla wafer,spring greens,london broil,dinner rolls,dressing mix,chilli sauce,garlic sauce,green chiles,liquid smoke,stuffing mix,tartar sauce,mustard seed,chili flakes,garam masala,coleslaw mix,ground meat,half half,texas toast,pasta sauce,taco shells,chili sauce,sweet chili,canned corn,hemp hearts,kidney bean,curry paste,avocado oil,grape jelly,corn flakes,egg noodles,sesame seed,celery seed,dry mustard,fennel seed,pudding mix,corn starch,dried thyme,dried basil,dried herbs,milk powder,hash browns,apple juice,apple cider,fresh herbs,sweet onion,chia seeds,pinto bean,white bean,poppy seed,star anise,muffin mix,corn syrup,monk fruit,dried dill,dried sage,dried herb,hash brown,tater tots,pea shoots,rib roast,gravy mix,ranch mix,bbq sauce,navy bean,split pea,pie crust,pie dough,cool whip,root beer,dr pepper,soup mix,cake mix,bok choy,snow pea,snap pea,old bay,au jus,bean sprouts,bell pepper,green bean,green onion,sweet potato,chile pepper,tuna steak,hot dog,cream cheese,half and half,sour cream,english muffin,black bean,chicken broth,chicken stock,beef broth,beef stock,vegetable broth,canned tomato,tomato paste,tomato sauce,crushed tomato,diced tomato,coconut milk,hot sauce,maple syrup,peanut butter,olive oil,soy sauce,fish sauce,oyster sauce,bread crumb,lemon juice,pumpkin puree,cream of chicken,cream of mushroom,enchilada sauce,sesame oil,baking powder,baking soda,bay leaf,bay leaves,black pepper,white pepper,chili powder,chocolate chip,ground clove,cream of tartar,garlic powder,ground ginger,italian seasoning,onion powder,pepper flake,powdered sugar,red pepper flake,brown sugar,ice cream,puff pastry,frozen peas,orange juice,paper towel,plastic wrap,trash bag,toilet paper'.split(',');
  const LEX = [];
  for (const [a, w] of Object.entries(WORDS)) { let s = ' ' + w + ' '; for (const p of PHR) if (s.includes(' ' + p + ' ')) { LEX.push([p, a]); s = s.replace(' ' + p + ' ', ' '); } s.trim().split(/\s+/).forEach(x => LEX.push([x, a])); }
  LEX.sort((x, y) => y[0].length - x[0].length);
  function aisle(name, learned = {}) {
    const k = key({name}); if (learned[k]) return learned[k];
    const s = ' ' + name.toLowerCase().replace(/[^a-zà-ÿ\- ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    if (/ frozen /.test(s)) return 'Frozen';
    if (/ vinegar | (?:broth|stock|soup) | black-eyed pea|coconut oil| tabasco | dijon | stewed tomato| butter beans? |cream-style| water chestnut|onion soup mix/.test(s)) return 'Pantry'; if (/ (?:lime juice|juice (?:and zest )?of .*(?:lime|lemon|orange)|zest|juice of |wonton)/.test(s)) return 'Produce'; if (/ (?:granulated (?:garlic|onion)|(?:garlic|onion|celery) salt) | pie spice | lard | pellets /.test(s)) return 'Spices and baking'; if (/cr[eè]me fra[iî]che/.test(s)) return 'Dairy and eggs'; if (/ (?:powder|extract|seasoning) /.test(s)) return 'Spices and baking';
    for (const [w, a] of LEX) if (new RegExp(` ${w}(?:e?s)? `).test(s.replace(/ies /g, 'y '))|| new RegExp(` ${w}(?:e?s)? `).test(s)) return a;
    return 'Other';
  }

  // ---- text to recipe, without Claude ----
  const clean = s => s.replace(/^\s*(?:#{1,6}\s+|>\s+)/, '').replace(/\*\*|__/g, '').trim();
  const bare = s => clean(s).replace(/^[\s•◦▪·*\-–—☐□▢✓]+(?:\[[ xX]?\]\s*)?/, '').trim();
  const SEC = [
    ['ingredients', /^(?:ingredients?|what you(?:'|’)?ll need|what you need|you will need|shopping list)(?: list)?\s*(?:\([^)]*\))?\s*:?$/i],
    ['steps', /^(?:directions?|instructions?|method|steps|preparation|procedure|how to make(?: it)?|cooking instructions)\s*:?$/i],
    ['notes', /^(?:notes?|tips?|recipe notes|cook(?:'|’)?s notes?|chef(?:'|’)?s notes?|comments?|nutrition(?:al)?(?: facts| info(?:rmation)?)?)\s*:?$/i]];
  const section = l => { const c = clean(l); for (const [n, r] of SEC) if (r.test(c)) return n; return null; };
  const META = [[/^(?:servings?|serves|yields?|makes)\s*:?\s+(.+)$/i, 'servings'], [/^(?:servings?|serves|yields?)\s*:\s*(.+)$/i, 'servings'], [/^(?:total(?: time)?|time)\s*:\s*(.+)$/i, 'time'], [/^((?:prep|cook)(?:ing)?(?: time)?\s*:\s*.+)$/i, 'time+'], [/^(?:source|from|link|url|website)\s*:\s*(.+)$/i, 'source'], [/^(?:tags?|keywords?)\s*:\s*(.+)$/i, 'tags'], [/^(?:category|folder|course)\s*:\s*(.+)$/i, 'folder']];
  function split(text) {
    text = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
    let parts = text.split(/\n[ \t]*(?:-{3,}|={3,}|\*{3,}|_{3,}|—{2,})[ \t]*(?=\n|$)|\f/);
    parts = parts.flatMap(p => {
      const L = p.split('\n'), at = L.map((l, i) => /^#\s+\S/.test(l) && !section(l) ? i : -1).filter(i => i >= 0);
      if (at.length < 2) return [p];
      return at.map((a, i) => L.slice(i ? a : 0, at[i + 1]).join('\n'));
    });
    // a piece that has only a section heading and no title belongs to the piece before it
    const out = [];
    for (const p of parts) { if (!p.trim()) continue; const first = p.trim().split('\n')[0]; if (out.length && section(first)) out[out.length - 1] += '\n' + p; else out.push(p.trim()); }
    return out;
  }
  function parse(text, fallback = '') {
    const r = {title: '', servings: '', time: '', source: '', folder: '', tags: [], ingredients: [], steps: [], notes: ''};
    const L = text.replace(/\r\n?/g, '\n').split('\n'), notes = []; let cur = null, any = L.some(l => section(l) === 'ingredients' || section(l) === 'steps'), auto = 'ingredients';
    for (const raw of L) {
      if (!raw.trim()) continue;
      const s = section(raw); if (s && r.title) { cur = s; continue; } if (s) { cur = s; r.title = fallback || 'Untitled recipe'; continue; }
      const c = clean(raw), b = bare(raw);
      if (!b || /^!\[/.test(c)) continue;
      if (!r.title) { if (/^https?:\/\/\S+$/.test(b)) { r.source = b; continue; } r.title = b.replace(/^(?:title|recipe|name)\s*:\s*/i, ''); continue; }
      let hit = false;
      if (cur !== 'steps' || b.length < 60) for (const [re, k] of META) { const m = b.match(re); if (m) { if (k === 'tags') r.tags = m[1].split(/[,;#]/).map(x => x.trim()).filter(Boolean); else if (k === 'time+') r.time = [r.time, m[1]].filter(Boolean).join(', '); else if (cur && k === 'servings' && r.servings) break; else r[k] = m[1]; hit = true; break; } }
      if (hit) continue;
      if (/^https?:\/\/\S+$/.test(b)) { r.source = r.source || b; continue; }
      let to = cur;
      if (!to) {
        if (any) to = 'notes';
        else {
          const numbered = /^(?:step\s*)?\d+[.)]\s+[A-Za-z]/i.test(c);
          if (numbered || (b.length > 70 && !QTY.test(b)) || (/^[A-Z][a-z]+\b.*\.$/.test(b) && b.split(' ').length > 4 && !QTY.test(b))) auto = 'steps';
          to = auto;
        }
      }
      if (to === 'steps') r.steps.push(b.replace(/^(?:step\s*)?\d+\s*[.):]\s+/i, '').replace(/^step\s*\d+\s*$/i, ''));
      else if (to === 'ingredients') r.ingredients.push(b); else notes.push(b);
    }
    r.steps = r.steps.filter(Boolean); r.notes = notes.join('\n'); r.title = r.title || fallback || 'Untitled recipe';
    return r;
  }
  const arr = v => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map(x => typeof x === 'string' ? x.trim() : x && typeof x === 'object' ? String(x.text || x.name || '').trim() : String(x)).filter(Boolean);
  const str = v => v == null ? '' : Array.isArray(v) ? v.map(str).filter(Boolean).join(', ') : typeof v === 'object' ? str(v.name || v.text || v.url || '') : String(v).trim();
  // Who added a recipe is kept as a first name and last initial only, because the app is shared.
  const who = (first, last = '') => {
    const W = str(first).replace(/[^\p{L}\p{M}'’ -]/gu, ' ').split(/\s+/).filter(Boolean); let i = (str(last).match(/\p{L}/u) || [''])[0].toUpperCase();
    if (W.length > 1 && (!i || W.at(-1)[0].toUpperCase() === i)) i = W.pop()[0].toUpperCase(); // a last name typed in the first box
    const f = W.slice(0, 2).map(w => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 30); return f && i ? `${f} ${i}.` : '';
  };
  const norm = o => ({title: (str(o.title || o.name) || 'Untitled recipe').slice(0, 200), servings: str(o.servings).slice(0, 80), time: str(o.time).slice(0, 120), source: str(o.source).slice(0, 500), folder: str(o.folder).slice(0, 60), tags: [...new Set(arr(typeof o.tags === 'string' ? o.tags.split(',') : o.tags).map(t => t.replace(/^#/, '').toLowerCase().slice(0, 40)))].slice(0, 20), ingredients: arr(o.ingredients).slice(0, 300), steps: arr(o.steps).slice(0, 300), est: o.est === true, variantOf: str(o.variantOf).slice(0, 80), variant: str(o.variant).slice(0, 60), notes: (typeof o.notes === 'string' ? o.notes : arr(o.notes).join('\n')).slice(0, 20000)});
  const dur = s => { const m = String(s || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return m && (m[1] || m[2] || m[3]) ? [m[1] && m[1] + ' days', m[2] && m[2] + ' hr', m[3] && m[3] + ' min'].filter(Boolean).join(' ') : str(s); };
  function jsonld(v) {
    const out = [], strip = h => new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.trim();
    const steps = x => Array.isArray(x) ? x.flatMap(steps) : typeof x === 'string' ? strip(x.replace(/<\/(p|li)>|<br\s*\/?>/gi, '\n')).split('\n') : x && x.itemListElement ? [...(x.name ? [x.name + ':'] : []), ...steps(x.itemListElement)] : x ? [strip(x.text || x.name)] : [];
    (function walk(x) {
      if (Array.isArray(x)) return x.forEach(walk); if (!x || typeof x !== 'object') return;
      if ([].concat(x['@type'] || []).includes('Recipe')) { out.push(norm({title: strip(x.name), servings: str([].concat(x.recipeYield || '')[0]), time: dur(x.totalTime || x.cookTime), source: str(x.url), folder: str([].concat(x.recipeCategory || '')[0]), tags: str(x.keywords), ingredients: arr(x.recipeIngredient || x.ingredients).map(strip), steps: steps(x.recipeInstructions), notes: strip(x.description)})); return; }
      Object.values(x).forEach(walk);
    })(v); return out;
  }
  function htmlText(h) {
    const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll('script,style,nav,footer,noscript').forEach(e => e.remove());
    d.querySelectorAll('br,p,div,li,h1,h2,h3,h4,h5,tr,section').forEach(e => e.after('\n'));
    return d.body.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
  }
  function html(h) {
    const d = new DOMParser().parseFromString(h, 'text/html'), out = [];
    d.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { out.push(...jsonld(JSON.parse(s.textContent))); } catch {} });
    return out.length ? {recipes: out} : {text: htmlText(h)};
  }
  function csv(t) {
    const rows = []; let r = [''], q = false;
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = false; } else r[r.length - 1] += c; } else if (c === '"') q = true; else if (c === ',') r.push(''); else if (c === '\n') { rows.push(r); r = ['']; } else if (c !== '\r') r[r.length - 1] += c; }
    if (r.some(Boolean)) rows.push(r);
    const h = (rows.shift() || []).map(x => x.replace(/^\ufeff/, '').toLowerCase().trim()), col = (...n) => h.findIndex(x => n.some(k => x.includes(k)));
    const c = {title: col('title', 'name'), ingredients: col('ingredient'), steps: col('direction', 'instruction', 'method', 'step'), servings: col('serving', 'yield'), time: col('total time', 'time'), source: col('url', 'source', 'link'), folder: col('folder', 'course', 'category'), tags: col('tag', 'keyword'), notes: col('note', 'description')};
    if (c.title < 0) return null;
    return rows.filter(r => r[c.title]).map(r => norm(Object.fromEntries(Object.entries(c).map(([k, i]) => [k, i < 0 ? '' : r[i] || '']))));
  }
  // Recipe names in headline case: small words stay lowercase, all-caps names calm down, "McCoy" and "BBQ" are left alone.
  const SMALL = new Set('a an the and but or nor for of in on at to by with w/ from as vs e y de con'.split(' '));
  function headline(t) {
    const W = String(t || '').trim().split(/\s+/), caps = t === t.toUpperCase() && t.length > 4;
    return W.map((w, i) => {
      const core = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), low = w.toLowerCase();
      if ((SMALL.has(core.toLowerCase()) || low === 'w/') && i && i < W.length - 1 && !/[:/(|–—-]$/.test(W[i - 1]) && !/^[("“{]/.test(w)) return low;
      if (/^(BBQ|DIY|BLT)$/i.test(core)) return w.toUpperCase();
      if (!caps && /\p{Ll}\p{Lu}/u.test(w)) return w;
      return (caps || (core.length > 3 && w === w.toUpperCase()) ? low : w).replace(/(^[^\p{L}\p{N}]*|[-–/])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
    }).join(' ');
  }
  return {headline, toNum, fmt, scale, serves, item, sum, show, key, AISLES, aisle, split, parse, who, norm, jsonld, html, htmlText, csv, QTY};
})();
if (typeof module !== 'undefined') module.exports = Core;
