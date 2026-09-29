/**
 * lane CS — stages 2 and 3: a seller's words become a catalogue decision.
 *
 * This file answers two questions and nothing else:
 *   1. which phone is this listing?  (`normaliseTitle` + `matchListing`)
 *   2. what should we do about it?   (`decide`)
 *
 * It is PURE — no network, no database, no file system — which is why
 * `match-test.mjs` can pin 60 cases against it in a second and why a disputed
 * decision can be replayed from the run JSON months later.
 *
 * THE THREE RULES THAT SHAPE EVERYTHING HERE
 *
 * `slugs are immutable` (repo rule 8). A slug is a URL somebody has linked to, so
 * the matcher's job is to find the EXISTING slug wherever one exists, and it
 * mints a new one only through `catalogueSlug`, the same function
 * `official-specs-to-catalogue.py` and the server's catalogue module use. Three
 * spellings of one function would be three spellings of one URL.
 *
 * `never invent a price` (repo rule 5). A decision without an evidence URL cannot
 * be produced by this file: every action carries the listing(s) it came from.
 *
 * `an ambiguous match is not a match`. When two catalogue phones both fit, the
 * listing is reported as `ambiguous` and NOTHING is written. Attaching ৳149,999 to
 * the wrong one of `iPhone 17 Pro` and `iPhone 17 Pro Max` is worse than missing
 * the row, because the wrong price looks exactly like a right one.
 */

/* ── brands ────────────────────────────────────────────────────────────────── */

/**
 * Seller spelling -> the catalogue's brand, and the model prefix to KEEP.
 *
 * Redmi and POCO are Xiaomi with the sub-brand kept in the model
 * (`xiaomi-redmi-15`, `xiaomi-poco-x7-pro`), because that is how 410 existing
 * slugs spell them and a second "Redmi" brand row would split the brand page, the
 * brand sitemap and every brand x band page in two. Same reason `OPPO` maps to the
 * existing `Oppo` row and `itel` stays lower-case: the catalogue's spelling wins.
 *
 * Lifted from `official-specs-to-catalogue.py`'s BRAND_TO_CATALOGUE so a slug
 * derived here and one derived there cannot differ.
 */
export const BRANDS = {
  samsung: 'Samsung',
  apple: 'Apple',
  xiaomi: 'Xiaomi',
  redmi: 'Xiaomi',
  poco: 'Xiaomi',
  oppo: 'Oppo',
  vivo: 'Vivo',
  realme: 'Realme',
  oneplus: 'OnePlus',
  honor: 'Honor',
  infinix: 'Infinix',
  tecno: 'Tecno',
  itel: 'itel',
  symphony: 'Symphony',
  walton: 'Walton',
  huawei: 'Huawei',
  nokia: 'Nokia',
  google: 'Google',
  motorola: 'Motorola',
  zte: 'ZTE',
  htc: 'HTC',
  lava: 'Lava',
  nothing: 'Nothing',
  iqoo: 'iQOO',
  benco: 'Benco',
  coolpad: 'Coolpad',
  hmd: 'HMD',
  tcl: 'TCL',
  xtra: 'XTRA',
  mhorse: 'MHorse',
};

/** Sub-brands whose name stays in the model, with the brand they belong to. */
export const SUB_BRANDS = { redmi: 'Xiaomi', poco: 'Xiaomi' };

/**
 * A product SERIES that identifies its maker on its own.
 *
 * Sellers very often drop the brand: Shop F lists `Redmi Note 15 Pro plus 5G`,
 * Shop B lists `iPhone 17`, Shop G lists `Galaxy A27 5G`. Only
 * unambiguous series are here. `Note`, `Smart`, `Hot` and `Zero` are deliberately
 * ABSENT: "Note" belongs to Redmi and Infinix both, and guessing would attach a
 * price to the wrong maker's phone.
 */
export const SERIES = {
  galaxy: 'Samsung',
  iphone: 'Apple',
  redmi: 'Xiaomi',
  poco: 'Xiaomi',
  nubia: 'ZTE',
  pixel: 'Google',
  nord: 'OnePlus',
  razr: 'Motorola',
  moto: 'Motorola',
  camon: 'Tecno',
  spark: 'Tecno',
  phantom: 'Tecno',
  pova: 'Tecno',
  narzo: 'Realme',
  primo: 'Walton',
  innova: 'Symphony',
  helio: 'Symphony',
  mate: 'Huawei',
  nova: 'Huawei',
  magic: 'Honor',
  wildfire: 'HTC',
  reno: 'Oppo',
};

/** Bangla brand names -> English, so a Bangla listing can match a phone we carry. */
export const BRAND_BN = {
  স্যামসাং: 'Samsung',
  অ্যাপল: 'Apple',
  আইফোন: 'Apple',
  শাওমি: 'Xiaomi',
  রেডমি: 'Xiaomi',
  অপ্পো: 'Oppo',
  ভিভো: 'Vivo',
  রিয়েলমি: 'Realme',
  ওয়ানপ্লাস: 'OnePlus',
  অনার: 'Honor',
  ইনফিনিক্স: 'Infinix',
  টেকনো: 'Tecno',
  আইটেল: 'itel',
  সিম্ফনি: 'Symphony',
  ওয়ালটন: 'Walton',
  নকিয়া: 'Nokia',
  হুয়াওয়ে: 'Huawei',
};

/**
 * The Bangla words a model name is actually written with, and the Bangla letters
 * Samsung's A/M/F/S naming uses.
 *
 * Deliberately SMALL. No seller on the current roster lists in Bangla — every tile
 * captured on 2026-09-29 is English — so this exists for the case where one does,
 * and for a Bangla query reaching the same normaliser. It is enough to MATCH a phone
 * we already carry, which is all a Bangla title is ever allowed to do: the `model`
 * column stores the English name, and transliterating a model we have never seen
 * would invent a name. A Bangla title that matches nothing is reported, not created.
 */
export const BN_WORDS = {
  গ্যালাক্সি: 'Galaxy',
  আইফোন: 'iPhone',
  রেডমি: 'Redmi',
  নোট: 'Note',
  প্রো: 'Pro',
  ম্যাক্স: 'Max',
  আল্ট্রা: 'Ultra',
  প্লাস: 'Plus',
  লাইট: 'Lite',
  এয়ার: 'Air',
  ফোল্ড: 'Fold',
  ফ্লিপ: 'Flip',
  এ: 'A',
  এম: 'M',
  এফ: 'F',
  এস: 'S',
  সি: 'C',
  জেড: 'Z',
  জিবি: 'GB',
};

const BN_DIGITS = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };

/** Bengali numerals -> ASCII. `১২৮ জিবি` has to become `128 GB` to be read at all. */
export function asciiDigits(text) {
  return (text || '').replace(/[০-৯]/g, (d) => BN_DIGITS[d] ?? d);
}

/* ── colours ───────────────────────────────────────────────────────────────── */

/**
 * The colour words the catalogue already uses, from
 * `official-specs-to-catalogue.py`'s COLOR_HEX keys. A colour outside this list is
 * still matched when the catalogue itself has it (`index.colours`), which is how
 * `Crest Teal` works once one phone carries it.
 */
export const COLOURS = [
  'midnight black', 'phantom black', 'space gray', 'space grey', 'rose gold', 'desert gold',
  'ocean blue', 'sky blue', 'dark blue', 'light blue', 'light green', 'dark green',
  'light pink', 'titanium black', 'titanium gray', 'titanium grey', 'crest teal',
  'grand black', 'summit platinum', 'haze blue', 'blue shadow', 'jet black',
  'black', 'white', 'silver', 'grey', 'gray', 'graphite', 'obsidian', 'gold', 'blue',
  'navy', 'green', 'mint', 'emerald', 'purple', 'violet', 'lavender', 'pink', 'red',
  'orange', 'yellow', 'bronze', 'copper', 'titanium', 'champagne', 'ivory', 'charcoal',
  'aurora', 'starlight', 'lemongrass', 'cyan', 'teal', 'lime', 'cream', 'porcelain',
  'snow', 'platinum', 'coral',
];

/* ── title noise ───────────────────────────────────────────────────────────── */

/**
 * Words that are on the tile and are not part of any model name.
 *
 * Every entry was seen on a real 2026-09-29 tile. The region tags matter most:
 * Shop D lists the same handset as AUS (official BD warranty) and IND
 * (grey-market, 30–40% cheaper), and leaving the tag in the model would create two
 * phones for one — while dropping it is safe because the seller's own AUS row is
 * the one we take.
 */
const NOISE = [
  /\bofficial\b/gi, /\bunofficial\b/gi, /\bglobal\s*version\b/gi, /\bglobal\b/gi,
  /\bbrand\s*new\b/gi, /\bbrand\b(?=\s|$)/gi, /\bpre[\s-]?order\b/gi, /\bpre[\s-]?book\b/gi,
  /\bprice\s+in\s+bangladesh\b/gi, /\bin\s+bangladesh\b/gi, /\bbangladesh\b/gi, /\bbd\b/gi,
  /\bsmart\s*phone\b/gi, /\bsmartphone\b/gi, /\bmobile\s*phone\b/gi, /\bhandset\b/gi,
  /\bdual\s*sim\b/gi, /\bsingle\s*sim\b/gi, /\bwarranty\b/gi, /\bnfc\b/gi,
  /\bedition\b/gi, /\bnew\b(?=\s|$)/gi, /\blatest\b/gi, /\bwith\s+free\s+[\w\s]+$/gi,
  /\b(?:aus|ind|hk|cn|jp|mea|uae|usa|eu)\b/gi,
  /\(\s*20\d\d\s*\)/g, /\b20\d\d\s*model\b/gi,
];

/** `+` -> ` plus `, so `Pro+` and `Pro Plus` become the same thing everywhere. */
function plusToWord(text) {
  return (text || '').replace(/\+/g, ' plus ');
}

/* ── memory ────────────────────────────────────────────────────────────────── */

/**
 * Real RAM, with extended/virtual RAM stripped.
 *
 * `24(12+12)GB RAM` is TWELVE gigabytes: the other twelve are swap, and
 * `variants.ram` is a specification that drives the search engine's RAM facet.
 * itel and Tecno both advertise the sum, and migration 1715000066000 already had to
 * correct `tecno-spark-50` from 8 to 4 for exactly this reason.
 */
function realRam(text, advertised) {
  const split = text.match(/(\d+)\s*[（(](\d+)\s*\+\s*(\d+)[)）]/);
  if (split) {
    const total = Number(split[1]);
    const a = Number(split[2]);
    const b = Number(split[3]);
    if (total === a + b && a >= 1 && a <= 32) return a;
  }
  return advertised;
}

/** The minimum storage-to-RAM ratio a real configuration has. */
const MIN_RATIO = 4;

/**
 * `{ ram, storage }` out of a title, or nulls.
 *
 * Five published grammars, in priority order, all of them on this roster today:
 *   `12/256`, `12GB/256GB`, `(8/128GB)`   RAM first, storage second
 *   `8+256GB`, `128+6`                    one unit for both halves — the LARGER
 *                                         figure is the storage, whichever side it
 *                                         is on, because the brands disagree
 *   `256GB ROM + 8GB RAM`                 explicitly labelled, either order
 *   `256GB`                               storage only
 *
 * The ratio guard is what stops `RAM = 12GB/16GB` (a tier LIST, not a
 * configuration) from shipping a phone with 16 GB of storage — the bug that put a
 * "OnePlus 15, 16 GB storage" row into an earlier pipeline.
 */
export function readMemory(title) {
  const t = asciiDigits(title || '');

  // labelled, either order
  const rom = t.match(/(\d+)\s*(GB|TB)\s*ROM/i);
  const ram = t.match(/(\d+)\s*(?:[（(](\d+)\s*\+\s*\d+[)）])?\s*GB\s*RAM/i);
  if (rom && ram) {
    const storage = Number(rom[1]) * (rom[2].toUpperCase() === 'TB' ? 1024 : 1);
    const r = Number(ram[2] || ram[1]);
    if (r >= 1 && r <= 32 && storage >= 16) return { ram: realRam(t, r), storage };
  }

  // RAM first with both units, or a bare slash pair
  const pair = t.match(/(?:^|[^\d])(\d{1,2})\s*(?:GB)?\s*[/\\]\s*(\d{2,4})\s*(GB|TB)?\b/i);
  if (pair) {
    const r = Number(pair[1]);
    const storage = Number(pair[2]) * ((pair[3] || '').toUpperCase() === 'TB' ? 1024 : 1);
    if (r >= 1 && r <= 32 && storage >= r * MIN_RATIO) return { ram: realRam(t, r), storage };
  }

  // one unit for both halves, either order — the larger figure is the storage
  const shared = t.match(/(?:^|[^\d])(\d{1,4})\s*(?:[（(](\d+)\s*\+\s*\d+[)）])?\s*\+\s*(\d{1,4})\s*(?:[（(](\d+)\s*\+\s*\d+[)）])?\s*(GB|TB)\b/i);
  if (shared) {
    const a = Number(shared[2] || shared[1]);
    const b = Number(shared[4] || shared[3]);
    const storage = Math.max(a, b);
    const r = Math.min(a, b);
    if (r >= 1 && r <= 32 && storage >= r * MIN_RATIO) return { ram: r, storage };
  }

  /* The same shared-unit shape with NO unit at all: `Spark 50 Pro 128+6`, straight
     off a Shop A tile, and `128+8` for its RAM twin. Tecno and itel both print it.
     The guards are what keep it safe: the larger figure must be a real storage tier
     (>= 16) and the smaller a real RAM size (<= 32), and the ratio guard applies as
     everywhere else — so `5G+ 8` and `144+60` cannot be read as a configuration. */
  const bare = t.match(/(?:^|[^\d.])(\d{1,4})\s*\+\s*(\d{1,4})(?![\d.])/);
  if (bare) {
    const a = Number(bare[1]);
    const b = Number(bare[2]);
    const storage = Math.max(a, b);
    const r = Math.min(a, b);
    if (r >= 1 && r <= 32 && storage >= 16 && storage >= r * MIN_RATIO) return { ram: r, storage };
  }

  /* storage only. `\d{1,4}` and not `\d{2,4}`: `iPhone 17 Pro Max 1TB` is a real
     tier and a two-digit minimum silently dropped every terabyte phone. The unit
     decides the range — 1–4 for TB, >= 16 for GB — so `1GB` and `9TB` are refused. */
  const solo = t.match(/(?:^|[^\d])(\d{1,4})\s*(GB|TB)\b/i);
  if (solo) {
    const n = Number(solo[1]);
    const terabytes = solo[2].toUpperCase() === 'TB';
    if (terabytes && n >= 1 && n <= 4) return { ram: null, storage: n * 1024 };
    if (!terabytes && n >= 16) return { ram: null, storage: n };
  }
  return { ram: null, storage: null };
}

/* ── the normaliser ────────────────────────────────────────────────────────── */

/**
 * A seller's title -> `{ brand, model, ram, storage, colour }`.
 *
 * `extraColours` lets the caller add the colour words the catalogue itself already
 * carries, which is how a colour outside the built-in vocabulary is recognised
 * without guessing.
 */
export function normaliseTitle(rawTitle, { extraColours = [] } = {}) {
  let t = asciiDigits(rawTitle || '').replace(/\s+/g, ' ').trim();

  /* Marketplace appends its spec sheet after a pipe:
     `Infinix HOT 70 Pro 5G+ 8+128GB | 6000mAh 45W 144Hz | Dimensity 7100`.
     No model name on this roster contains a pipe, so the first one ends the name. */
  t = t.split('|')[0].trim();

  /* The card's own truncation. Shop G prints
     `Samsung Galaxy A27 5G (6/128GB) - Bl...` — the colour is cut off ON THE PAGE,
     and the ellipsis has to go before anything else reads that tail as a word. */
  const truncated = /(?:\u2026|\.\.\.)\s*$/.test(t);
  t = t.replace(/(?:\u2026|\.\.\.)\s*$/, '').trim();

  /* `<model> - <colour>`: the separator Shop G and several others use. Cut only
     when the tail has NO DIGIT, so a model whose name contains a hyphenated number
     is untouched — and this is the fix for a real defect, not a tidy-up: without it
     the colour debris stayed in the model and MINTED A NEW SLUG. The run produced
     `samsung-galaxy-a27-5g-bl`, `oppo-a6-saphire` and nine more permanent junk URLs
     for phones the catalogue already carries.
     The tail is kept as the colour when the card did not truncate it; a truncated
     colour is dropped, because half a colour name is not a configuration. */
  let tailColour = '';
  const dashCut = t.match(/^(.*?)\s+[-\u2013\u2014]\s+([^\d]*)$/);
  if (dashCut && dashCut[1].trim().length >= 3) {
    const tail = dashCut[2].trim();
    t = dashCut[1].trim();
    /* The tail is a colour ONLY if it survives the noise filter. Marketplace and Tecno
       write `… (4GB/64GB and 4GB/128GB) - Official` and `- Unofficial`, and on the
       first real run those words became the variant COLOUR on seven offers — a
       configuration named "Official", which is not a thing a buyer can choose. */
    let candidate = ` ${tail} `;
    for (const rx of NOISE) candidate = candidate.replace(rx, ' ');
    candidate = candidate.replace(/\s+/g, ' ').trim();
    if (!truncated && candidate.length >= 3) tailColour = candidate;
  }

  // Bangla brand words first: they are a brand, not part of the model.
  let brand = '';
  for (const [bn, en] of Object.entries(BRAND_BN)) {
    if (t.includes(bn)) {
      brand = en;
      t = t.replace(new RegExp(bn, 'g'), ' ');
    }
  }
  /* Then the Bangla model vocabulary, longest first so `গ্যালাক্সি` is not eaten by a
     single-letter entry. Only ever enough to MATCH — see BN_WORDS. */
  if (/[\u0980-\u09FF]/.test(t)) {
    for (const bn of Object.keys(BN_WORDS).sort((a, b) => b.length - a.length)) {
      if (t.includes(bn)) t = t.split(bn).join(` ${BN_WORDS[bn]} `);
    }
    t = t.replace(/\s+/g, ' ').trim();
    /* `A 17` has to become `A17`: Bangla writes the letter and the number as separate
       tokens, and `Galaxy A 17` matches nothing. Only a single letter is joined. */
    t = t.replace(/\b([A-Z])\s+(\d)/g, '$1$2');
  }

  /* `5G+` is connectivity marketing, not part of a name. Removed BEFORE plusToWord,
     or `Infinix HOT 70 Pro 5G+ 8+128GB` ends up modelled as "HOT 70 Pro 5G Plus"
     and matches nothing. Infinix does sell a `Pro+`, and that plus is untouched
     because this only fires on a plus that immediately follows 5G/4G. */
  t = t.replace(/\b([45])\s*g\s*\+/gi, ' $1G ').replace(/\s+/g, ' ').trim();

  const memory = readMemory(t);

  // colour, longest match first so `midnight black` wins over `black`
  const vocabulary = [...extraColours.map((c) => String(c).toLowerCase()), ...COLOURS]
    .filter((c) => c && c !== 'default')
    .sort((a, b) => b.length - a.length);
  let colour = tailColour
    ? tailColour.replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : '';
  for (const word of colour ? [] : vocabulary) {
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(?:^|[\\s(\\[,\\-])${esc}(?:$|[\\s)\\],\\-])`, 'i');
    if (!rx.test(t)) continue;
    /* Absorb an adjacent second colour word: `coral red`, `midnight blue`,
       `titanium grey`. Retailers compound freely and only some pairs are in the
       vocabulary, so `vivo y21d coral red` would otherwise store "Coral" and leave
       "Red" in the model. One extra word, on either side, and only when that word is
       itself a colour. */
    let matched = word;
    const after = new RegExp(`${esc}\\s+([a-z]+)`, 'i').exec(t);
    if (after && vocabulary.includes(after[1].toLowerCase())) matched = `${word} ${after[1].toLowerCase()}`;
    const before = new RegExp(`([a-z]+)\\s+${esc}`, 'i').exec(t);
    if (matched === word && before && vocabulary.includes(before[1].toLowerCase())) {
      matched = `${before[1].toLowerCase()} ${word}`;
    }
    colour = matched.replace(/\b\w/g, (c) => c.toUpperCase());
    t = t.replace(new RegExp(matched.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
    break;
  }

  // memory and noise out of the name
  t = t
    .replace(/\(\s*\d{1,2}\s*(?:GB)?\s*[/\\+]\s*\d{2,4}\s*(?:GB|TB)?\s*\)/gi, ' ')
    .replace(/\d{1,2}\s*(?:[（(]\d+\s*\+\s*\d+[)）])?\s*GB\s*RAM/gi, ' ')
    .replace(/\d{2,4}\s*(?:GB|TB)\s*ROM/gi, ' ')
    .replace(/\d{1,2}\s*(?:GB)?\s*[/\\]\s*\d{2,4}\s*(?:GB|TB)?/gi, ' ')
    /* With OR without a trailing unit: `8+128GB` and the unitless `128+6` that
       Shop A prints for a Tecno. Digits are required on BOTH sides of the plus,
       so a model ending in `Pro+` is untouched. */
    .replace(/(?:^|[^\d.])\d{1,4}\s*\+\s*\d{1,4}\s*(?:GB|TB)?\b/gi, ' ')
    /* `\d{1,4}`, so `1TB` leaves the model. With a two-digit minimum it stayed, and
       specsite's `Samsung Galaxy S26 Ultra 1TB` would have minted
       `samsung-galaxy-s26-ultra-1tb` — a storage tier as a separate phone page. */
    .replace(/\b\d{1,4}\s*(?:GB|TB)\b/gi, ' ');
  for (const rx of NOISE) t = t.replace(rx, ' ');
  /* Brackets and conjunctions left behind by the memory strip. A tile reading
     `TECNO Spark Go 3 (4GB/64GB and 4GB/128GB) - Official` becomes
     `Spark Go 3 ( and )` once the two tiers are removed, and the leftovers then had
     to be rescued by the colour-tail rung — which worked by luck, not by rule. No
     catalogue model name contains a bracket: they are always tier annotations. */
  t = t.replace(/[()\[\]]/g, ' ').replace(/\b(?:and|&)\b/gi, ' ');
  t = plusToWord(t).replace(/\s+/g, ' ').trim();

  // brand: an explicit leading brand word, then a sub-brand, then a series
  const words = t.split(/\s+/).filter(Boolean);
  const first = (words[0] || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!brand && BRANDS[first]) {
    brand = BRANDS[first];
    if (!SUB_BRANDS[first]) words.shift();
  }
  if (!brand) {
    for (const w of words) {
      const key = w.toLowerCase().replace(/[^a-z]/g, '');
      if (SERIES[key]) {
        brand = SERIES[key];
        break;
      }
    }
  }
  /* A second brand word inside the model is a doubled name — `Vivo Vivo Y200` was a
     real defect fixed by migration 1715000028000 — so one leading repeat comes off. */
  if (brand && words.length > 1) {
    const second = (words[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (BRANDS[second] === brand && !SUB_BRANDS[second]) words.shift();
  }

  let model = words.join(' ').replace(/\s+/g, ' ').trim();
  // trailing connectivity is marketing, and cmpkey strips it for comparison anyway
  model = model.replace(/\s*\b(5g|4g|lte)\b\s*$/i, '').trim();
  model = model.replace(/^[\s\-–,(]+|[\s\-–,()]+$/g, '').trim();
  // Title Case only the all-lower words, so `iPhone` and `iQOO` survive intact
  model = model
    .split(' ')
    .map((w) => (/^[a-z]/.test(w) && w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');

  return { brand, model, ram: memory.ram, storage: memory.storage, colour };
}

/* ── keys ──────────────────────────────────────────────────────────────────── */

/**
 * The comparison key. Deliberately lossier than the slug:
 * punctuation and spaces go, `+` becomes `plus`, and a trailing or standalone
 * `5G`/`4G`/`LTE` goes — the official sites market the same handset as
 * "Redmi Note 17 Pro 5G" that the catalogue carries as "Redmi Note 17 Pro", and two
 * pages for one phone is the duplicate this key exists to prevent.
 *
 * Verbatim in behaviour with `cmpkey()` in
 * `developement/tools/official-specs-to-catalogue.py`. Used ONLY for comparison,
 * never to write a slug.
 */
export function cmpkey(brand, model) {
  let m = plusToWord((model || '').toLowerCase());
  m = m.replace(/\b5\s*g\b/g, ' ').replace(/\b(lte|4g)\b/g, ' ');
  m = m.replace(/[^a-z0-9]+/g, '');
  return `${(brand || '').trim().toLowerCase()}|${m}`;
}

/**
 * The catalogue's slug function, and the ONLY way a new URL is minted here.
 * Identical to `sl()` in the python tools and `catalogueSlug()` in
 * `server/src/catalogue/catalogue.constants.ts` — three call sites, one rule, so a
 * slug can never disagree with itself.
 */
export function catalogueSlug(brand, model) {
  return `${brand ?? ''} ${model ?? ''}`
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/* ── the index ─────────────────────────────────────────────────────────────── */

/**
 * Build the lookup from a `GET /api/phones?pageSize=1000` payload (or any array of
 * `{ slug, brand, model, availability, ram, storage }`).
 */
export function buildIndex(phones, { colours = [] } = {}) {
  const byKey = new Map();
  const bySlug = new Map();
  for (const p of phones || []) {
    if (!p || !p.slug) continue;
    bySlug.set(p.slug, p);
    const key = cmpkey(p.brand, p.model);
    const list = byKey.get(key);
    if (list) list.push(p);
    else byKey.set(key, [p]);
  }
  return { byKey, bySlug, colours };
}

/** Levenshtein distance, capped — only ever used with a limit of 1. */
function editDistance(a, b, limit = 1) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Words that NAME A MODEL and may therefore never be dropped as if they were a
 * colour. `iPhone 17 Pro` is not `iPhone 17`, `Galaxy S25 Ultra` is not
 * `Galaxy S25`, and a Lite is a cheaper phone at a different price.
 */
const MODEL_SUFFIXES = new Set([
  'pro', 'max', 'plus', 'ultra', 'lite', 'air', 'mini', 'fe', 'neo', 'prime', 'power',
  'turbo', 'speed', 'active', 'fold', 'flip', 'edge', 'note', 'elite', 'young', 'youth',
]);

/** The digits of a key, in order. Two phones with different numbers are different. */
function numbersOf(key) {
  return (key.match(/\d+/g) || []).join('.');
}

/**
 * Which catalogue phone is this?
 *
 * `{ slug, how, candidates }`. `how` is `exact` | `slug` | `fuzzy` | `ambiguous` |
 * `none`, and only the first three carry a slug.
 *
 * THE LADDER, and why each rung is safe:
 *   exact   the comparison keys are equal;
 *   slug    `catalogueSlug(brand, model)` equals an existing slug — this is what
 *           catches the sub-brand spellings (`xiaomi-poco-x7-pro`) and the fifteen
 *           legacy doubled slugs (`vivo-vivo-y200`), whose `model` had its brand
 *           prefix stripped by migration 1715000028000 while the slug kept it;
 *   fuzzy   one character apart AND every number identical. The number guard is the
 *           whole safety of this rung: `Galaxy A16` can never reach `Galaxy A17`
 *           and `Note 60` can never reach `Note 6`, while `nubia A36` reaches
 *           `Nubia A36` and `Nord CE4 Lite` reaches `Nord CE 4 Lite`.
 *
 * Two or more survivors is `ambiguous`, and an ambiguous listing is never written.
 */
export function matchListing(normalised, index) {
  const { brand, model } = normalised;
  if (!brand || !model) return { slug: null, how: 'none', candidates: [] };

  const key = cmpkey(brand, model);
  const exact = index.byKey.get(key);
  if (exact && exact.length === 1) return { slug: exact[0].slug, how: 'exact', candidates: [exact[0].slug] };
  if (exact && exact.length > 1) {
    return { slug: null, how: 'ambiguous', candidates: exact.map((p) => p.slug) };
  }

  const derived = catalogueSlug(brand, model);
  if (index.bySlug.has(derived)) return { slug: derived, how: 'slug', candidates: [derived] };
  /* The doubled-slug shape: the catalogue kept `vivo-vivo-y200` while `model`
     became `Y200`, so the brand appears twice in the slug and once in the model. */
  const doubled = catalogueSlug(brand, `${brand} ${model}`);
  if (index.bySlug.has(doubled)) return { slug: doubled, how: 'slug', candidates: [doubled] };

  const wantNumbers = numbersOf(key);
  const near = [];
  for (const [candidateKey, phones] of index.byKey) {
    if (numbersOf(candidateKey) !== wantNumbers) continue;
    if (editDistance(candidateKey, key, 1) <= 1) near.push(...phones.map((p) => p.slug));
  }
  if (near.length === 1) return { slug: near[0], how: 'fuzzy', candidates: near };
  if (near.length > 1) return { slug: null, how: 'ambiguous', candidates: near };

  /* LAST RUNG: drop a trailing word and try once more, treating it as a colour the
     vocabulary does not know. Shop I derives its titles from the URL slug, so the
     colour arrives welded to the name — `vivo Y05 Voyage` for the phone the
     catalogue carries as `vivo-y05` — and on the first real run that minted a new
     slug for a phone we already had.
     Three things keep this narrow: it runs only when every other rung has failed;
     it drops exactly ONE word, never two; and it refuses to drop a word that names
     a MODEL, because `iPhone 17 Pro` and `iPhone 17` are different phones and
     `Galaxy S25 Ultra` is not `Galaxy S25`. */
  const words = model.trim().split(/\s+/);
  if (words.length > 1) {
    const last = words[words.length - 1];
    if (/^[A-Za-z]{3,}$/.test(last) && !MODEL_SUFFIXES.has(last.toLowerCase())) {
      const shorter = words.slice(0, -1).join(' ');
      const shorterKey = cmpkey(brand, shorter);
      const hit = index.byKey.get(shorterKey);
      if (hit && hit.length === 1) {
        return { slug: hit[0].slug, how: 'colour-tail', candidates: [hit[0].slug], droppedWord: last };
      }
      const derivedShort = catalogueSlug(brand, shorter);
      if (index.bySlug.has(derivedShort)) {
        return { slug: derivedShort, how: 'colour-tail', candidates: [derivedShort], droppedWord: last };
      }
    }
  }
  return { slug: null, how: 'none', candidates: [] };
}

/* ── the decision engine ───────────────────────────────────────────────────── */

/**
 * Is this model name safe to mint a PERMANENT URL from?
 *
 * A slug is forever (repo rule 8), so the bar for creating one is higher than the
 * bar for matching. This is the backstop behind the title cleaning: on the first
 * real run the colour debris left in Shop G titles produced eleven slugs like
 * `samsung-galaxy-a27-5g-bl` and `oppo-a6-saphire` for phones the catalogue already
 * carried. The separator handling fixed the cause; this refuses the symptom
 * whatever the cause, and reports it instead of writing it.
 *
 * Every real model name in the catalogue passes: the longest is
 * `Redmi Note 17 Pro Max` (5 words, 21 characters).
 */
export function plausibleNewModel(model) {
  const m = (model || '').trim();
  if (m.length < 2) return 'too_short';
  if (m.length > 44) return 'too_long';
  const words = m.split(/\s+/);
  if (words.length > 6) return 'too_many_words';
  /* A trailing one-or-two-letter fragment is debris — but ONLY when it is not all-caps.
     The first version refused any 1–2 letter last word and lost three real phones in one
     run: `ZTE nubia Neo 5 GT`, `Google Pixel 11 Pro XL`, `Google Pixel 10 Pro XL`. A real
     model suffix is upper-case (GT, XL, FE, SE, XT, TT); truncated colour debris is
     title-case (`… - Bl`, from Shop G's own ellipsis), which is what this guard is
     for and what it still refuses. */
  const last = words[words.length - 1];
  if (words.length > 1 && /^[A-Za-z]{1,2}$/.test(last) && last !== last.toUpperCase()) {
    return 'trailing_fragment';
  }
  /* NO `no_letters` rule. There was one, and it refused `OnePlus 12`: the brand word is
     split off, so a numeric-only model is the normal shape for a whole family the
     catalogue already carries — `oneplus-oneplus-13`, `xiaomi-xiaomi-15`. `too_short`
     below already rejects the junk that rule was aimed at. */
  return '';
}

/** Sellers whose listing is never, on its own, evidence to ADD a phone. */
export const NEVER_ALONE = ['marketplace'];

/** `extract.mjs` stock -> the offers table's stock value. */
function offerStock(stock) {
  if (stock === 'coming_soon') return 'coming_soon';
  if (stock === 'in' || stock === 'unknown') return 'in_stock';
  return null; // 'out' -> this routine never changes a stock state
}

/**
 * Turn matched and unmatched listings into actions.
 *
 * `minPricedSellers` is the contract's D3 threshold, default 1 and named so the
 * owner can move it with a flag rather than a code change. `DROP-SYNC.md` §6 set it
 * at 2; the owner's instruction of 2026-09-29 is "if we miss any phone a top seller
 * sells, add it", and the risk the old bar managed — an unverifiable addition — is
 * now carried by the evidence URL and the dated snapshot every write leaves behind.
 * Marketplace still never counts on its own, whatever the threshold.
 */
export function decide(listings, index, options = {}) {
  const {
    minPricedSellers = 1,
    neverAlone = NEVER_ALONE,
    referenceSites = ['specsite'],
    today = new Date().toISOString().slice(0, 10),
    /* `{ '<brand>|<cmpkey model>': { storage, ram } }` — what a spec source
       published for a candidate whose tile carried no tier. Supplied by the driver
       on a SECOND decide() pass, after stage 4. Never a guess: an entry exists only
       because a maker's own page said so. */
    storageFallback = {},
    /* `{ '<brand>|<cmpkey model>': { statusText, sourceSaysRumoured, releasedAt } }` —
       the spec stage's `specFacts`. What it is for is §rumoured below. */
    specFacts = {},
  } = options;

  const actions = [];
  const stats = {
    listings: (listings || []).length,
    matched: 0,
    unmatched: 0,
    ambiguous: 0,
    skipped: {},
  };
  const bump = (reason) => {
    stats.skipped[reason] = (stats.skipped[reason] || 0) + 1;
  };

  // group: matched listings by slug, unmatched by comparison key
  const matchedGroups = new Map();
  const newGroups = new Map();

  for (const listing of listings || []) {
    const norm = normaliseTitle(listing.title, { extraColours: index.colours });
    if (!norm.brand) {
      bump('no_brand');
      actions.push({ action: 'skip_no_brand', title: listing.title, evidence: [listing] });
      continue;
    }
    const hit = matchListing(norm, index);
    const entry = { listing, norm, hit };
    if (hit.how === 'ambiguous') {
      stats.ambiguous += 1;
      actions.push({
        action: 'ambiguous',
        title: listing.title,
        brand: norm.brand,
        model: norm.model,
        candidates: hit.candidates,
        written: false,
        evidence: [listing],
      });
      continue;
    }
    if (hit.slug) {
      stats.matched += 1;
      const list = matchedGroups.get(hit.slug);
      if (list) list.push(entry);
      else matchedGroups.set(hit.slug, [entry]);
    } else {
      stats.unmatched += 1;
      const key = cmpkey(norm.brand, norm.model);
      const list = newGroups.get(key);
      if (list) list.push(entry);
      else newGroups.set(key, [entry]);
    }
  }

  // ── matched phones: offers only. This routine never renames or re-specs one.
  for (const [slug, entries] of matchedGroups) {
    const phone = index.bySlug.get(slug) || {};
    for (const { listing, norm, hit } of entries) {
      const stock = offerStock(listing.stock);
      if (!stock) {
        /* An out-of-stock reading changes nothing: the routine never removes an
           offer and never moves a stock state — that is the supervised sync's job,
           with a migration and a reason (mobile.bd rule 6). */
        bump('out_of_stock_no_action');
        continue;
      }
      if (referenceSites.includes(listing.seller)) {
        bump('reference_site_no_offer');
        continue;
      }
      const storage = norm.storage ?? phone.storage ?? null;
      if (!storage) {
        bump('no_storage');
        actions.push({ action: 'skip_no_storage', slug, title: listing.title, evidence: [listing] });
        continue;
      }
      const ram = norm.ram ?? phone.ram ?? 0;
      actions.push({
        action: 'offer_upsert',
        slug,
        matchedBy: hit.how,
        sellerSlug: listing.seller,
        variant: { storage, ram, color: norm.colour || 'Default' },
        price: listing.price,
        stock,
        bookingDeposit: listing.bookingDeposit ?? null,
        productPageUrl: listing.href,
        readAt: listing.readAt,
        /* Reported so the run JSON can say how many prices came off a tile that did
           not state its stock — true of Marketplace, Shop C, Shop D and Shop I
           category pages, where a visible price IS the offer. */
        flags: [
          ...(listing.stock === 'unknown' && listing.price ? ['stock_unknown'] : []),
          ...(hit.how === 'colour-tail' ? [`colour_tail:${hit.droppedWord}`] : []),
          ...(hit.how === 'fuzzy' ? ['fuzzy_match'] : []),
        ],
        graduatesFrom: ['upcoming', 'unconfirmed', 'untracked'].includes(phone.availability)
          ? phone.availability
          : null,
        evidence: [listing],
      });
    }
  }

  // ── new candidates: the decision table
  for (const [, entries] of newGroups) {
    const { norm } = entries[0];
    const slug = catalogueSlug(norm.brand, norm.model);
    /* A price ALONE is not enough to create a phone: the tile must also offer a row
       this routine may write. On the first real run `samsung-galaxy-f23` was created
       `available` from a priced Shop H tile that said Stock Out, so it would
       have had zero offer rows — and the re-sync CTE unpublishes an `available`
       phone with no offer rows, i.e. a page created and immediately 404'd. A phone
       whose only evidence is an out-of-stock reading waits for the next run. */
    const priced = entries.filter(
      (e) =>
        e.listing.price &&
        !referenceSites.includes(e.listing.seller) &&
        offerStock(e.listing.stock),
    );
    const pricedButOut = entries.filter(
      (e) =>
        e.listing.price &&
        !referenceSites.includes(e.listing.seller) &&
        !offerStock(e.listing.stock),
    );
    const pricedSellers = new Set(priced.map((e) => e.listing.seller));
    const countable = new Set([...pricedSellers].filter((s) => !neverAlone.includes(s)));
    const listedNoPrice = entries.filter(
      (e) => !e.listing.price && !referenceSites.includes(e.listing.seller),
    );
    const onlyReference = entries.every((e) => referenceSites.includes(e.listing.seller));
    const fallback = storageFallback[cmpkey(norm.brand, norm.model)] || {};
    const storage = norm.storage ?? fallback.storage ?? null;
    const evidence = entries.map((e) => e.listing);
    if (norm.storage == null && fallback.storage != null && norm.ram == null) {
      norm.ram = fallback.ram ?? null;
    }

    /* ── RUMOURED: a phone that does not exist yet is not written, however complete
       its spec table looks. ─────────────────────────────────────────────────────────
       `samsung-galaxy-s27-ultra` came through this pipeline as `untracked` with 13 of 14
       core fields — and every one of those figures is a rumour-mill "expected" value.
       Publishing them would be inventing specs (repo rule: never invent a spec), and a
       complete-looking table is the most convincing way to do it. The source says so in
       as many words: its page reads `Status = Rumored` and
       `Release date = Not announced yet`.

       Two branches, either is enough:
         1. the SPEC SOURCE says the phone is rumoured / expected / not announced;
         2. no real release date AND no seller lists it — nobody has published a date and
            nobody is selling it, so there is no evidence it exists.
       A phone with a real release date (past OR future) and a seller listing keeps its
       normal path: that is a launch, which PO rule 1 says must be published. Nothing is
       written for a rumoured candidate; it is reported, and the next run picks it up the
       day a date or a seller appears. */
    const facts = specFacts[cmpkey(norm.brand, norm.model)] || {};
    const hasSeller = priced.length + pricedButOut.length + listedNoPrice.length > 0;
    if (facts.sourceSaysRumoured || (!facts.releasedAt && !hasSeller)) {
      bump(facts.sourceSaysRumoured ? 'rumoured_by_source' : 'rumoured_no_date_no_seller');
      actions.push({
        action: 'rumoured',
        slug,
        brand: norm.brand,
        model: norm.model,
        because: facts.sourceSaysRumoured ? 'source_status' : 'no_release_date_and_no_seller',
        statusText: facts.statusText || null,
        releasedAt: facts.releasedAt || null,
        specSource: facts.source || 'none',
        coreFields: facts.coreFields ?? 0,
        written: false,
        evidence,
      });
      continue;
    }

    /* The gate before a permanent URL exists, checked FIRST so a spec-dump title is
       reported as the junk it is rather than as a missing storage tier. */
    const suspicious = plausibleNewModel(norm.model);
    if (suspicious) {
      bump(`model_suspicious:${suspicious}`);
      actions.push({
        action: 'skip_model_suspicious',
        slug,
        brand: norm.brand,
        model: norm.model,
        reason: suspicious,
        title: entries[0].listing.title,
        evidence,
      });
      continue;
    }

    if (!storage) {
      /* DEFERRED, not skipped. `Samsung Galaxy S27 Ultra` and `Galaxy S22` arrive with
         no storage tier on the tile, and a tier may never be invented — but the
         official spec document publishes one, and stage 4 runs after this one. The
         driver collects these, looks the models up, and calls decide() again with
         `storageFallback`; only a candidate no spec source knows is truly unaddable.
         Nothing is written from this action. */
      bump('deferred_no_storage');
      actions.push({
        action: 'defer_no_storage',
        slug,
        brand: norm.brand,
        model: norm.model,
        ram: norm.ram ?? null,
        evidence,
      });
      continue;
    }

    if (countable.size >= minPricedSellers) {
      actions.push({
        action: 'phone_add',
        slug,
        brand: norm.brand,
        model: norm.model,
        availability: 'available',
        storage,
        ram: norm.ram ?? 0,
        colour: norm.colour || 'Default',
        pricedSellers: [...countable],
        singleSeller: countable.size === 1,
        offers: priced
          .filter((e) => offerStock(e.listing.stock))
          .map((e) => ({
            sellerSlug: e.listing.seller,
            variant: {
              storage: e.norm.storage ?? storage,
              ram: e.norm.ram ?? norm.ram ?? 0,
              color: e.norm.colour || 'Default',
            },
            price: e.listing.price,
            stock: offerStock(e.listing.stock),
            productPageUrl: e.listing.href,
            readAt: e.listing.readAt,
          })),
        evidence,
      });
      continue;
    }

    if (!priced.length && pricedButOut.length) {
      bump('out_of_stock_only');
      actions.push({
        action: 'skip_out_of_stock_only',
        slug,
        brand: norm.brand,
        model: norm.model,
        evidence,
      });
      continue;
    }

    if (pricedSellers.size && !countable.size) {
      /* Only Marketplace priced it. Its listings are usually grey-market or marketplace,
         and the checklist has said since August that it never counts alone. */
      bump('marketplace_only');
      actions.push({ action: 'skip_marketplace_only', slug, brand: norm.brand, model: norm.model, evidence });
      continue;
    }

    if (listedNoPrice.length) {
      /* A tracked seller lists it and nobody prices it: published as `upcoming`
         with `coming_soon` rows and a booking deposit where one is published.
         Hiding a launched phone is the worst outcome (mobile.bd product rule 1). */
      actions.push({
        action: 'phone_add_upcoming',
        slug,
        brand: norm.brand,
        model: norm.model,
        availability: 'upcoming',
        storage,
        ram: norm.ram ?? 0,
        colour: norm.colour || 'Default',
        offers: listedNoPrice.map((e) => ({
          sellerSlug: e.listing.seller,
          variant: {
            storage: e.norm.storage ?? storage,
            ram: e.norm.ram ?? norm.ram ?? 0,
            color: e.norm.colour || 'Default',
          },
          price: null,
          stock: 'coming_soon',
          bookingDeposit: e.listing.bookingDeposit ?? null,
          productPageUrl: e.listing.href,
          readAt: e.listing.readAt,
        })),
        evidence,
      });
      continue;
    }

    if (onlyReference) {
      /* Nobody we track sells it, but the maker documents it: published as
         `untracked` — specs only, zero offer rows, no price anywhere. */
      actions.push({
        action: 'phone_add_untracked',
        slug,
        brand: norm.brand,
        model: norm.model,
        availability: 'untracked',
        storage,
        ram: norm.ram ?? 0,
        colour: norm.colour || 'Default',
        offers: [],
        evidence,
      });
      continue;
    }

    bump('no_usable_evidence');
    actions.push({ action: 'skip_no_evidence', slug, brand: norm.brand, model: norm.model, evidence });
  }

  stats.byAction = {};
  for (const a of actions) stats.byAction[a.action] = (stats.byAction[a.action] || 0) + 1;
  stats.today = today;
  return { actions, stats };
}
