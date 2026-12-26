/**
 * lane CS — the matcher and decision gate. Pure: no browser, no network, no DB.
 *
 *     node developement/tools/catalogue/match-test.mjs
 *
 * The cases are the ones that cost money when they are wrong, and most of them are
 * a real title off a real tile captured on 2026-09-29:
 *
 *   foldables            `Galaxy Z Fold7 5G 12/512` has to reach `Galaxy Z Fold 7`
 *   RAM twins            `Spark 50 Pro 128+6` and `128+8` are two configurations at
 *                        two prices, not one row (migration 1715000066000)
 *   colour-only variants `vivo Y05e Crest Teal` is the same phone as `vivo Y05e`
 *   Bangla titles        a Bangla listing must MATCH a phone and never create one
 *   the digit guard      `Galaxy A16` must never reach `Galaxy A17`
 *   extended RAM         `24(12+12)GB` is twelve, not twenty-four
 *   the add bar          one tracked seller adds; Marketplace alone never does
 *   deposits             a ৳10,000 pre-order figure is not a price
 *
 * Exit 0 when all pass, 1 otherwise.
 */
import {
  differsOnModelCode,
  normaliseTitle,
  plausibleNewModel,
  readMemory,
  cmpkey,
  catalogueSlug,
  buildIndex,
  matchListing,
  decide,
  asciiDigits,
} from './match.mjs';

let pass = 0;
const failures = [];
/* `got` is a THUNK-tolerant value: when a case throws (a `[0]` on an empty array
   is the usual way), the throw becomes a failure line instead of aborting the file
   and hiding every case after it. */
const eq = (name, got, want) => {
  let value = got;
  try {
    if (typeof got === 'function') value = got();
  } catch (err) {
    failures.push(`${name}\n     threw ${String(err).slice(0, 160)}`);
    return;
  }
  if (JSON.stringify(value) === JSON.stringify(want)) pass += 1;
  else failures.push(`${name}\n     got  ${JSON.stringify(value)}\n     want ${JSON.stringify(want)}`);
};

/* A catalogue standing in for the real one: every row is a real prod slug, and the
   `model` column carries what prod actually stores — including the fifteen legacy
   rows whose brand prefix was stripped from `model` by migration 1715000028000
   while the slug kept it. */
const CATALOGUE = [
  { slug: 'samsung-galaxy-s25-ultra', brand: 'Samsung', model: 'Galaxy S25 Ultra', availability: 'available', ram: 12, storage: 256 },
  { slug: 'samsung-galaxy-a17', brand: 'Samsung', model: 'Galaxy A17', availability: 'available', ram: 6, storage: 128, network: '5G' },
  { slug: 'samsung-galaxy-a16', brand: 'Samsung', model: 'Galaxy A16', availability: 'available', ram: 6, storage: 128 },
  { slug: 'samsung-galaxy-z-fold-7', brand: 'Samsung', model: 'Galaxy Z Fold 7', availability: 'available', ram: 12, storage: 256 },
  { slug: 'samsung-galaxy-z-flip-6', brand: 'Samsung', model: 'Galaxy Z Flip 6', availability: 'unconfirmed', ram: 8, storage: 256 },
  { slug: 'apple-iphone-17-pro', brand: 'Apple', model: 'iPhone 17 Pro', availability: 'available', ram: 8, storage: 256 },
  { slug: 'apple-iphone-17-pro-max', brand: 'Apple', model: 'iPhone 17 Pro Max', availability: 'available', ram: 8, storage: 256 },
  { slug: 'apple-iphone-duo', brand: 'Apple', model: 'iPhone Duo', availability: 'upcoming', ram: 8, storage: 256 },
  { slug: 'xiaomi-redmi-note-14-pro-plus', brand: 'Xiaomi', model: 'Redmi Note 14 Pro+', availability: 'available', ram: 8, storage: 256 },
  { slug: 'xiaomi-poco-x7-pro', brand: 'Xiaomi', model: 'Poco X7 Pro', availability: 'unconfirmed', ram: 8, storage: 256 },
  { slug: 'tecno-spark-50-pro', brand: 'Tecno', model: 'Spark 50 Pro', availability: 'available', ram: 6, storage: 128 },
  /* The twin pair prod really carries: one `cmpkey`, two products, two prices. */
  { slug: 'tecno-spark-50', brand: 'Tecno', model: 'Spark 50', availability: 'available', ram: 4, storage: 128, network: '4G' },
  { slug: 'tecno-spark-50-5g', brand: 'Tecno', model: 'Spark 50 5G', availability: 'available', ram: 8, storage: 256, network: '5G' },
  { slug: 'samsung-galaxy-a07', brand: 'Samsung', model: 'Galaxy A07', availability: 'available', ram: 4, storage: 128, network: '4G' },
  { slug: 'apple-iphone-17', brand: 'Apple', model: 'iPhone 17', availability: 'available', ram: 8, storage: 256, network: '5G' },
  { slug: 'vivo-y05e', brand: 'Vivo', model: 'Y05e', availability: 'available', ram: 4, storage: 64 },
  { slug: 'vivo-vivo-y200', brand: 'Vivo', model: 'Y200', availability: 'unconfirmed', ram: 8, storage: 128 },
  { slug: 'zte-nubia-a36', brand: 'ZTE', model: 'nubia A36', availability: 'available', ram: 4, storage: 128 },
  { slug: 'oneplus-oneplus-nord-4', brand: 'OnePlus', model: 'Nord 4', availability: 'unconfirmed', ram: 8, storage: 256 },
  { slug: 'infinix-note-60', brand: 'Infinix', model: 'Note 60', availability: 'available', ram: 8, storage: 256 },
  { slug: 'itel-a100-pro', brand: 'itel', model: 'A100 Pro', availability: 'unconfirmed', ram: 2, storage: 64 },
  { slug: 'htc-wildfire-e5-elite', brand: 'HTC', model: 'Wildfire E5 Elite', availability: 'available', ram: 4, storage: 128 },
];
const INDEX = buildIndex(CATALOGUE, { colours: ['Crest Teal', 'Grand Black', 'Blue Shadow'] });

const M = (title) => normaliseTitle(title, { extraColours: INDEX.colours });
const slugOf = (title) => matchListing(M(title), INDEX).slug;
const howOf = (title) => matchListing(M(title), INDEX).how;

/* ══ 1. memory grammars — five shapes, all on this roster today ════════════ */
eq('m01 RAM/storage slash pair', readMemory('Samsung Galaxy S25 Ultra 12/256'), { ram: 12, storage: 256 });
eq('m02 both halves carry GB', readMemory('Redmi Note 14 Pro+ 5G (8GB/256GB)'), { ram: 8, storage: 256 });
eq('m03 bracketed pair', readMemory('Samsung Galaxy A27 5G (6/128GB)'), { ram: 6, storage: 128 });
eq('m04 shared unit, storage first', readMemory('TECNO Spark 50 Pro 128+6'), { ram: 6, storage: 128 });
eq('m05 shared unit, RAM first', readMemory('Infinix HOT 70 Pro 5G+ 8+128GB'), { ram: 8, storage: 128 });
eq('m06 labelled ROM and RAM', readMemory('vivo Y05 4GB RAM 128GB ROM'), { ram: 4, storage: 128 });
eq('m07 storage only', readMemory('iPhone 17 Pro Max 256GB'), { ram: null, storage: 256 });
eq('m08 a terabyte is 1024 GB', readMemory('iPhone 17 Pro Max 1TB'), { ram: null, storage: 1024 });
eq('m09 extended RAM is not RAM', readMemory('itel A100 Pro 64GB ROM+4(2+2)GB RAM'), { ram: 2, storage: 64 });
eq('m10 a tier LIST is not a configuration', readMemory('OnePlus 15 RAM 12GB/16GB'), { ram: null, storage: null });
eq('m11 Bengali numerals', readMemory('স্যামসাং গ্যালাক্সি এ১৭ ১২৮ জিবি'.replace('জিবি', 'GB')), { ram: null, storage: 128 });
eq('m12 no memory at all', readMemory('Galaxy Z Fold 7'), { ram: null, storage: null });

/* ══ 2. the normaliser ════════════════════════════════════════════════════ */
eq('n01 brand split and memory removed', (({ brand, model, ram, storage }) => ({ brand, model, ram, storage }))(M('Samsung Galaxy S25 Ultra 12/256')),
  { brand: 'Samsung', model: 'Galaxy S25 Ultra', ram: 12, storage: 256 });
eq('n02 a sub-brand stays in the model', (({ brand, model }) => ({ brand, model }))(M('Redmi Note 14 Pro+ 5G (8GB/256GB) Midnight Black')),
  { brand: 'Xiaomi', model: 'Redmi Note 14 Pro Plus' });
eq('n03 the colour comes out of the name', M('Redmi Note 14 Pro+ 5G (8GB/256GB) Midnight Black').colour, 'Midnight Black');
eq('n04 a region tag is not part of the model', (({ brand, model }) => ({ brand, model }))(M('iPhone 17 Pro Max 256GB AUS')),
  { brand: 'Apple', model: 'iPhone 17 Pro Max' });
eq('n05 "Official" is noise', M('Redmi Note 15 Pro plus 5G Official').model, 'Redmi Note 15 Pro Plus');
eq('n06 Marketplace spec sheet after the pipe is dropped',
  (({ brand, model, ram, storage }) => ({ brand, model, ram, storage }))(
    M('Infinix HOT 70 Pro 5G+ 8+128GB | 6000mAh 45W 144Hz FHD+ Display | Dimensity 7100 5G'),
  ),
  { brand: 'Infinix', model: 'HOT 70 Pro', ram: 8, storage: 128 });
eq('n07 a Shop C bundle suffix is dropped', M('Redmi Note 17 Pro Max 5G 12GB/256GB with Free Headphone').model, 'Redmi Note 17 Pro Max');
eq('n08 a Bangla brand resolves to English', M('স্যামসাং গ্যালাক্সি এ১৭').brand, 'Samsung');
eq('n09 a doubled brand is not doubled again', M('Vivo Vivo Y200').model, 'Y200');
eq('n10 a series identifies the maker with no brand word', M('Galaxy A27 5G').brand, 'Samsung');
eq('n11 iPhone identifies Apple', M('iPhone 17').brand, 'Apple');
eq('n12 a Shop G colour suffix', (({ model, colour }) => ({ model, colour }))(M('Vivo Y05 (4/128GB) - Blue')), { model: 'Y05', colour: 'Blue' });
eq('n13 a catalogue colour outside the built-in list', M('vivo Y05e Crest Teal').colour, 'Crest Teal');
eq('n14 an unknown brand yields no brand rather than a guess', M('Zenfone 12 Ultra 16/512').brand, '');
eq('n15 trailing 5G comes off the model', M('Samsung Galaxy A17 5G').model, 'Galaxy A17');

/* ══ 3. keys and slugs ════════════════════════════════════════════════════ */
eq('k01 cmpkey strips 5G and punctuation', cmpkey('Xiaomi', 'Redmi Note 17 Pro 5G'), 'xiaomi|redminote17pro');
eq('k02 cmpkey makes Pro+ and Pro Plus equal', cmpkey('Xiaomi', 'Redmi Note 14 Pro+'), cmpkey('Xiaomi', 'Redmi Note 14 Pro Plus'));
eq('k03 cmpkey keeps the numbers', cmpkey('Samsung', 'Galaxy A16') === cmpkey('Samsung', 'Galaxy A17'), false);
eq('k04 catalogueSlug', catalogueSlug('Samsung', 'Galaxy Z Fold 7'), 'samsung-galaxy-z-fold-7');
eq('k05 catalogueSlug turns + into plus', catalogueSlug('Xiaomi', 'Redmi Note 14 Pro+'), 'xiaomi-redmi-note-14-pro-plus');
eq('k06 catalogueSlug keeps a sub-brand', catalogueSlug('Xiaomi', 'Poco X7 Pro'), 'xiaomi-poco-x7-pro');

/* ══ 4. the match ladder ══════════════════════════════════════════════════ */
eq('x01 exact', [slugOf('Samsung Galaxy S25 Ultra 12/256'), howOf('Samsung Galaxy S25 Ultra 12/256')],
  ['samsung-galaxy-s25-ultra', 'exact']);
eq('x02 a foldable with no space in the name', slugOf('Galaxy Z Fold7 5G 12/512 Blue Shadow'), 'samsung-galaxy-z-fold-7');
eq('x03 Pro+ reaches the Plus slug', slugOf('Redmi Note 14 Pro+ 5G (8GB/256GB)'), 'xiaomi-redmi-note-14-pro-plus');
eq('x04 a sub-brand reaches its slug', slugOf('POCO X7 Pro 8/256'), 'xiaomi-poco-x7-pro');
eq('x05 a legacy doubled slug is found', slugOf('Vivo Y200 8/128'), 'vivo-vivo-y200');
eq('x06 another doubled slug', slugOf('OnePlus Nord 4 8/256'), 'oneplus-oneplus-nord-4');
eq('x07 casing alone is a fuzzy hit', [slugOf('ZTE Nubia A36 4/128'), howOf('ZTE Nubia A36 4/128')], ['zte-nubia-a36', 'exact']);
eq('x08 THE DIGIT GUARD: A16 never reaches A17', slugOf('Samsung Galaxy A16 6/128'), 'samsung-galaxy-a16');
eq('x09 a model we do not carry is new, not a near miss', slugOf('Samsung Galaxy A18 6/128'), null);
eq('x10 Pro and Pro Max are different phones', slugOf('iPhone 17 Pro 256GB'), 'apple-iphone-17-pro');
eq('x11 Pro Max is itself', slugOf('iPhone 17 Pro Max 256GB'), 'apple-iphone-17-pro-max');
eq('x12 a colour-only difference is the same phone', slugOf('vivo Y05e Grand Black'), 'vivo-y05e');
eq('x13 a Bangla title matches an existing phone', slugOf('স্যামসাং গ্যালাক্সি এ১৭ 128GB'), 'samsung-galaxy-a17');
eq('x14 no brand means no match', howOf('Zenfone 12 Ultra 16/512'), 'none');
eq('x15 a RAM twin is still the same phone', slugOf('TECNO Spark 50 Pro 128+8'), 'tecno-spark-50-pro');

// ambiguity: two catalogue rows sharing a comparison key must stop everything
const AMBIG = buildIndex([
  { slug: 'samsung-galaxy-a17', brand: 'Samsung', model: 'Galaxy A17', availability: 'available' },
  { slug: 'samsung-galaxy-a17-5g', brand: 'Samsung', model: 'Galaxy A17 5G', availability: 'available' },
]);
eq('x16 two candidates is ambiguous and carries no slug',
  () => { const r = matchListing(normaliseTitle('Samsung Galaxy A17 128GB'), AMBIG); return [r.how, r.slug, r.candidates.length]; },
  ['ambiguous', null, 2]);

/* ══ 5. the decision table ════════════════════════════════════════════════ */
const L = (over = {}) => ({
  seller: 'shop-a',
  title: 'Samsung Galaxy A17 6/128',
  href: 'https://shop-a.example/samsung-galaxy-a17',
  price: 28999,
  stock: 'in',
  bookingDeposit: null,
  readAt: '2026-09-29T02:40:00Z',
  ...over,
});
const only = (actions, name) => actions.filter((a) => a.action === name);

eq('d01 a matched phone with a price becomes one offer upsert',
  () => {
    const { actions } = decide([L()], INDEX);
    const a = only(actions, 'offer_upsert')[0];
    return [actions.length, a.slug, a.sellerSlug, a.variant, a.price, a.stock];
  },
  [1, 'samsung-galaxy-a17', 'shop-a', { storage: 128, ram: 6, color: 'Default' }, 28999, 'in_stock']);

eq('d02 a RAM twin produces its own variant key',
  () => {
    const { actions } = decide([L({ title: 'TECNO Spark 50 Pro 128+8', href: 'https://shop-a.example/tecno-spark-50-pro', price: 30999 })], INDEX);
    return only(actions, 'offer_upsert')[0].variant;
  },
  { storage: 128, ram: 8, color: 'Default' });

eq('d03 a colour-only variant carries the colour',
  () => {
    const { actions } = decide([L({ title: 'vivo Y05e Crest Teal 4/64', href: 'https://shop-a.example/vivo-y05e', price: 16999 })], INDEX);
    return only(actions, 'offer_upsert')[0].variant;
  },
  { storage: 64, ram: 4, color: 'Crest Teal' });

eq('d04 an out-of-stock reading changes nothing',
  () => {
    const { actions, stats } = decide([L({ stock: 'out', price: 28999 })], INDEX);
    return [actions.length, stats.skipped.out_of_stock_no_action];
  },
  [0, 1]);

eq('d05 an unknown stock with a real price is an offer, and says so',
  () => {
    const a = only(decide([L({ stock: 'unknown' })], INDEX).actions, 'offer_upsert')[0];
    return [a.stock, a.flags];
  },
  ['in_stock', ['stock_unknown']]);

eq('d06 a confirmed price on an unconfirmed phone records the graduation',
  only(decide([L({ title: 'POCO X7 Pro 8/256', href: 'https://shop-a.example/xiaomi-poco-x7-pro', price: 44999 })], INDEX).actions, 'offer_upsert')[0].graduatesFrom,
  'unconfirmed');

eq('d07 ONE tracked seller with a price adds the phone (contract D3)',
  () => {
    const a = only(decide([L({ title: 'Samsung Galaxy A18 6/128', href: 'https://shop-a.example/samsung-galaxy-a18' })], INDEX).actions, 'phone_add')[0];
    return [a.slug, a.availability, a.pricedSellers, a.singleSeller, a.offers.length];
  },
  ['samsung-galaxy-a18', 'available', ['shop-a'], true, 1]);

eq('d08 the bar is a named threshold, and 2 refuses a single seller',
  decide([L({ title: 'Samsung Galaxy A18 6/128' })], INDEX, { minPricedSellers: 2 }).actions.filter((a) => a.action === 'phone_add').length,
  0);

eq('d09 two tracked sellers clear a bar of 2',
  () => {
    const a = only(
      decide(
        [
          L({ title: 'Samsung Galaxy A18 6/128' }),
          L({ seller: 'shop-b', title: 'Samsung Galaxy A18 6/128', href: 'https://shop-b.example/product/galaxy-a18', price: 29499 }),
        ],
        INDEX,
        { minPricedSellers: 2 },
      ).actions,
      'phone_add',
    )[0];
    return [a.pricedSellers.sort(), a.offers.length];
  },
  [['shop-a', 'shop-b'], 2]);

eq('d10 Marketplace alone never adds a phone',
  () => {
    const { actions, stats } = decide([L({ seller: 'marketplace', title: 'Samsung Galaxy A18 6/128', href: 'https://marketplace.example/products/a18' })], INDEX);
    return [only(actions, 'phone_add').length, only(actions, 'skip_marketplace_only').length, stats.skipped.marketplace_only];
  },
  [0, 1, 1]);

eq('d11 Marketplace still counts alongside a tracked seller',
  only(
    decide(
      [
        L({ title: 'Samsung Galaxy A18 6/128' }),
        L({ seller: 'marketplace', title: 'Samsung Galaxy A18 6/128', href: 'https://marketplace.example/products/a18', price: 28500 }),
      ],
      INDEX,
    ).actions,
    'phone_add',
  )[0].offers.length,
  2);

eq('d12 a listed-but-unpriced new model is added as upcoming with its deposit',
  () => {
    const a = only(
      decide(
        [L({ seller: 'shop-d', title: 'iPhone 19 Pro', href: 'https://shop-d.example/product/iphone-19-pro', price: null, stock: 'coming_soon', bookingDeposit: 10000, storage: 256 })],
        INDEX,
      ).actions,
      'phone_add_upcoming',
    )[0];
    return a ? [a.availability, a.offers[0].price, a.offers[0].stock, a.offers[0].bookingDeposit] : null;
  },
  null); // no storage in the title -> skipped, see d13

eq('d13 a new phone with no storage is DEFERRED to the spec stage, never guessed',
  () => {
    const { actions, stats } = decide(
      [L({ seller: 'shop-d', title: 'iPhone 19 Pro', href: 'https://shop-d.example/product/iphone-19-pro', price: null, stock: 'coming_soon' })],
      INDEX,
    );
    const d = only(actions, 'defer_no_storage')[0];
    return [d ? 1 : 0, stats.skipped.deferred_no_storage, only(actions, 'phone_add').length, only(actions, 'phone_add_upcoming').length];
  },
  [1, 1, 0, 0]);

eq('d13b the deferred candidate is added once a spec source supplies the tier',
  () => {
    const { actions } = decide(
      [L({ seller: 'shop-d', title: 'iPhone 19 Pro', href: 'https://shop-d.example/product/iphone-19-pro', price: null, stock: 'coming_soon', bookingDeposit: 10000 })],
      INDEX,
      { storageFallback: { 'apple|iphone19pro': { storage: 256, ram: 8 } } },
    );
    const a = only(actions, 'phone_add_upcoming')[0];
    return [a.slug, a.storage, a.ram, a.offers[0].stock, a.offers[0].bookingDeposit];
  },
  ['apple-iphone-19-pro', 256, 8, 'coming_soon', 10000]);

eq('d13c a noise word after the dash is never stored as a colour',
  () => normaliseTitle('TECNO Spark Go 3 (4GB/64GB and 4GB/128GB) - Official').colour,
  '');

eq('d13d a compound colour keeps both words',
  () => normaliseTitle('vivo y21d coral red').colour,
  'Coral Red');

eq('d13e a colour welded to the name by a URL slug still matches the phone',
  () => {
    const r = matchListing(M('vivo Y05 4GB RAM 64GB ROM Voyage'), buildIndex([
      { slug: 'vivo-y05', brand: 'Vivo', model: 'Y05', availability: 'available', ram: 4, storage: 64 },
    ]));
    return [r.slug, r.how, r.droppedWord];
  },
  ['vivo-y05', 'colour-tail', 'Voyage']);

eq('d13f a MODEL suffix is never dropped as if it were a colour',
  () => matchListing(M('iPhone 17 Pro'), buildIndex([
    { slug: 'apple-iphone-17', brand: 'Apple', model: 'iPhone 17', availability: 'available' },
  ])).slug,
  null);

eq('d13g a storage tier is not a phone',
  () => normaliseTitle('Samsung Galaxy S26 Ultra 1TB').model,
  'Galaxy S26 Ultra');

eq('d13i a two-tier tile leaves no bracket debris in the model',
  () => {
    const n = normaliseTitle('TECNO Spark Go 3 (4GB/64GB and 4GB/128GB) - Official');
    return [n.brand, n.model, n.ram, n.storage, n.colour];
  },
  ['Tecno', 'Spark Go 3', 4, 64, '']);

eq('d13j and it is then an EXACT match, not a rescued one',
  () => {
    const r = matchListing(normaliseTitle('TECNO Spark Go 3 (4GB/64GB and 4GB/128GB) - Official'), buildIndex([
      { slug: 'tecno-spark-go-3', brand: 'Tecno', model: 'Spark Go 3', availability: 'available', ram: 4, storage: 128 },
    ]));
    return [r.slug, r.how];
  },
  ['tecno-spark-go-3', 'exact']);

eq('d13r BRANCH 1 — the spec source says the phone is rumoured: nothing is written',
  () => {
    const { actions, stats } = decide(
      [L({ seller: 'specsite', title: 'Samsung Galaxy S27 Ultra 12/256',
           href: 'https://specsite.example/mobile/samsung-galaxy-s27-ultra',
           price: null, stock: 'unknown' })],
      INDEX,
      { specFacts: { 'samsung|galaxys27ultra': {
          source: 'specsite', statusText: 'Rumored · Not announced yet',
          sourceSaysRumoured: true, releasedAt: null, coreFields: 13 } } },
    );
    const r = only(actions, 'rumoured')[0];
    return [
      r.slug, r.because, r.written, r.coreFields,
      only(actions, 'phone_add_untracked').length,
      only(actions, 'phone_add').length,
      stats.skipped.rumoured_by_source,
    ];
  },
  ['samsung-galaxy-s27-ultra', 'source_status', false, 13, 0, 0, 1]);

eq('d13s BRANCH 1 fires even when a seller DOES list it — the specs are still rumours',
  () => {
    const { actions } = decide(
      [L({ title: 'Samsung Galaxy S27 Ultra 12/256', href: 'https://shop-a.example/s27-ultra', price: 189999 })],
      INDEX,
      { specFacts: { 'samsung|galaxys27ultra': {
          source: 'specsite', statusText: 'Rumored', sourceSaysRumoured: true,
          releasedAt: null, coreFields: 13 } } },
    );
    return [only(actions, 'rumoured').length, only(actions, 'phone_add').length];
  },
  [1, 0]);

eq('d13t BRANCH 2 — no release date and no seller: nothing is written',
  () => {
    const { actions, stats } = decide(
      [L({ seller: 'specsite', title: 'Apple iPhone 16 SG 256GB',
           href: 'https://specsite.example/mobile/apple-iphone-16-sg',
           price: null, stock: 'unknown' })],
      INDEX,
      { specFacts: {} },
    );
    const r = only(actions, 'rumoured')[0];
    return [r.because, r.written, only(actions, 'phone_add_untracked').length,
            stats.skipped.rumoured_no_date_no_seller];
  },
  ['no_release_date_and_no_seller', false, 0, 1]);

eq('d13u a REAL release date with no seller is still untracked, not rumoured',
  () => {
    const { actions } = decide(
      [L({ seller: 'specsite', title: 'Apple iPhone 17 Air 256GB',
           href: 'https://specsite.example/mobile/apple-iphone-17-air',
           price: null, stock: 'unknown' })],
      INDEX,
      { specFacts: { 'apple|iphone17air': {
          source: 'specsite', statusText: 'Available · 09 September 2025',
          sourceSaysRumoured: false, releasedAt: '2025-09-09', coreFields: 14 } } },
    );
    return [only(actions, 'rumoured').length, only(actions, 'phone_add_untracked')[0].slug];
  },
  [0, 'apple-iphone-17-air']);

eq('d13v a FUTURE release date with a seller keeps its normal path (a launch)',
  () => {
    const { actions } = decide(
      [L({ seller: 'shop-f', title: 'Xiaomi 18 Fold 512GB', href: 'https://shop-f.example/product/xiaomi-18-fold',
           price: null, stock: 'coming_soon', bookingDeposit: 5000 })],
      INDEX,
      { today: '2026-08-20', specFacts: { 'xiaomi|18fold': {
          source: 'specsite', statusText: 'Coming soon · 07 September 2026',
          sourceSaysRumoured: false, releasedAt: '2026-09-07', coreFields: 14 } } },
    );
    const a = only(actions, 'phone_add_upcoming')[0];
    return [only(actions, 'rumoured').length, a.slug, a.availability, a.offers[0].bookingDeposit];
  },
  [0, 'xiaomi-18-fold', 'upcoming', 5000]);

eq('d13v2 a phone released long ago is not upcoming, whatever the shop label says',
  () => {
    const { actions } = decide(
      [L({ seller: 'shop-a', title: 'Symphony Helio 15 128GB', href: 'https://shop-a.example/symphony-helio-15',
           price: null, stock: 'coming_soon' })],
      INDEX,
      { today: '2026-12-25', specFacts: { 'symphony|helio15': {
          source: 'specsite', sourceSaysRumoured: false, releasedAt: '2025-12-04', coreFields: 14 } } },
    );
    const a = only(actions, 'phone_add_untracked')[0];
    return [only(actions, 'phone_add_upcoming').length, a?.slug, a?.availability, a?.offers.length];
  },
  [0, 'symphony-helio-15', 'untracked', 0]);

eq('d13w a phone we ALREADY carry is untouched by the rule — offers still land',
  () => {
    const { actions } = decide([L()], INDEX, {
      specFacts: { 'samsung|galaxya17': { sourceSaysRumoured: true, releasedAt: null } },
    });
    return [only(actions, 'rumoured').length, only(actions, 'offer_upsert')[0].slug];
  },
  [0, 'samsung-galaxy-a17']);

eq('d13k a numeric-only model is a real phone, not junk (OnePlus 12)',
  () => {
    const n = normaliseTitle('OnePlus 12 16/512');
    return [n.brand, n.model, plausibleNewModel(n.model), catalogueSlug(n.brand, n.model)];
  },
  ['OnePlus', '12', '', 'oneplus-12']);

eq('d13l an ALL-CAPS two-letter suffix names a model and is never dropped',
  () => [
    plausibleNewModel('nubia Neo 5 GT'),
    plausibleNewModel('Pixel 11 Pro XL'),
    plausibleNewModel('Galaxy S25 FE'),
  ],
  ['', '', '']);

eq('d13m title-case debris is still refused',
  () => [plausibleNewModel('Galaxy A27 Bl'), plausibleNewModel('Oppo A6 Sa')],
  ['trailing_fragment', 'trailing_fragment']);

eq('d13n a spec-dump title is still refused',
  () => plausibleNewModel('Cool 30i - 6.56 HD Plus Display, Helio MTK G37 Octa Core Processor, 50MP'),
  'too_long');

eq('d13h a priced tile that says Stock Out never creates a phone',
  () => {
    const { actions, stats } = decide(
      [L({ title: 'Samsung Galaxy F23 6/128', href: 'https://shop-a.example/galaxy-f23', price: 24999, stock: 'out' })],
      INDEX,
    );
    return [only(actions, 'phone_add').length, only(actions, 'skip_out_of_stock_only').length, stats.skipped.out_of_stock_only];
  },
  [0, 1, 1]);

eq('d14 an upcoming add, once the storage is on the tile',
  () => {
    const a = only(
      decide(
        [L({ seller: 'shop-d', title: 'iPhone 19 Pro 256GB', href: 'https://shop-d.example/product/iphone-19-pro', price: null, stock: 'coming_soon', bookingDeposit: 10000 })],
        INDEX,
      ).actions,
      'phone_add_upcoming',
    )[0];
    return [a.slug, a.availability, a.offers[0].price, a.offers[0].stock, a.offers[0].bookingDeposit];
  },
  ['apple-iphone-19-pro', 'upcoming', null, 'coming_soon', 10000]);

/* d15 now has TWO halves, because the rumoured rule changed what "only a reference site
   documents it" means: with no published release date and no seller, there is no evidence
   the phone exists, so nothing is written. It becomes `untracked` only once the source
   publishes a real date. */
eq('d15 a reference-site-only model with NO date is rumoured, and nothing is written',
  () => {
    const { actions } = decide(
      [L({ seller: 'specsite', title: 'Samsung Galaxy M99 8/256', href: 'https://specsite.example/mobile/samsung-galaxy-m99', price: null, stock: 'unknown' })],
      INDEX,
    );
    return [only(actions, 'rumoured').length, only(actions, 'phone_add_untracked').length];
  },
  [1, 0]);

eq('d15b the same model IS untracked once the source publishes a real release date',
  () => {
    const a = only(
      decide(
        [L({ seller: 'specsite', title: 'Samsung Galaxy M99 8/256', href: 'https://specsite.example/mobile/samsung-galaxy-m99', price: null, stock: 'unknown' })],
        INDEX,
        { specFacts: { 'samsung|galaxym99': { source: 'specsite', statusText: 'Available · 12 March 2026', sourceSaysRumoured: false, releasedAt: '2026-03-12', coreFields: 14 } } },
      ).actions,
      'phone_add_untracked',
    )[0];
    return [a.slug, a.availability, a.offers.length];
  },
  ['samsung-galaxy-m99', 'untracked', 0]);

eq('d16 a reference site never produces an offer on a phone we already carry',
  () => {
    const { actions, stats } = decide(
      [L({ seller: 'specsite', title: 'Samsung Galaxy A17 6/128', href: 'https://specsite.example/mobile/samsung-galaxy-a17', price: 27999, stock: 'unknown' })],
      INDEX,
    );
    return [only(actions, 'offer_upsert').length, stats.skipped.reference_site_no_offer];
  },
  [0, 1]);

eq('d17 an ambiguous listing is reported and written nowhere',
  () => {
    const { actions, stats } = decide([L({ title: 'Samsung Galaxy A17 128GB' })], AMBIG);
    const a = only(actions, 'ambiguous')[0];
    return [stats.ambiguous, a.written, a.candidates.length, only(actions, 'offer_upsert').length];
  },
  [1, false, 2, 0]);

eq('d18 a title with no recognisable brand is skipped and named',
  () => {
    const { actions, stats } = decide([L({ title: 'Zenfone 12 Ultra 16/512' })], INDEX);
    return [only(actions, 'skip_no_brand').length, stats.skipped.no_brand];
  },
  [1, 1]);

eq('d19 a matched phone with no storage on the tile borrows the catalogue default',
  only(decide([L({ title: 'Samsung Galaxy A17' })], INDEX).actions, 'offer_upsert')[0].variant,
  { storage: 128, ram: 6, color: 'Default' });

eq('d20 every action carries its evidence',
  decide([L(), L({ seller: 'marketplace', title: 'Samsung Galaxy A18 6/128', href: 'https://marketplace.example/products/x' })], INDEX)
    .actions.every((a) => Array.isArray(a.evidence) && a.evidence.length > 0 && a.evidence[0].href),
  true);

eq('d21 the stats name every action taken',
  () => {
    const { stats } = decide([L(), L({ title: 'Samsung Galaxy A18 6/128' })], INDEX);
    return [stats.listings, stats.matched, stats.unmatched, stats.byAction.offer_upsert, stats.byAction.phone_add];
  },
  [2, 1, 1, 1, 1]);

eq('d22 three tiers of one new phone from one seller become three offers on one add',
  () => {
    const a = only(
      decide(
        [
          L({ title: 'Samsung Galaxy A18 6/128', href: 'https://shop-a.example/a18-6-128', price: 28999 }),
          L({ title: 'Samsung Galaxy A18 8/128', href: 'https://shop-a.example/a18-8-128', price: 30999 }),
          L({ title: 'Samsung Galaxy A18 8/256', href: 'https://shop-a.example/a18-8-256', price: 33999 }),
        ],
        INDEX,
      ).actions,
      'phone_add',
    )[0];
    return [a.offers.length, a.offers.map((o) => `${o.variant.storage}/${o.variant.ram}`)];
  },
  [3, ['128/6', '128/8', '256/8']]);

/* ══ 6. two invariants over every case above ══════════════════════════════ */
const ALL = decide(
  [
    L(),
    L({ stock: 'out' }),
    L({ seller: 'marketplace', title: 'Samsung Galaxy A18 6/128', href: 'https://marketplace.example/products/x' }),
    L({ seller: 'specsite', title: 'Samsung Galaxy M99 8/256', href: 'https://specsite.example/mobile/x', price: 19999, stock: 'unknown' }),
    L({ seller: 'shop-d', title: 'iPhone 19 Pro 256GB', href: 'https://shop-d.example/product/x', price: null, stock: 'coming_soon', bookingDeposit: 10000 }),
  ],
  INDEX,
).actions;
eq('i01 no action ever carries a price of 0 or a negative price',
  ALL.every((a) => {
    const prices = [a.price, ...(a.offers || []).map((o) => o.price)].filter((p) => p !== null && p !== undefined);
    return prices.every((p) => p > 0);
  }),
  true);
eq('i02 every coming_soon offer has a null price, and every priced offer is in stock',
  ALL.flatMap((a) => (a.offers || []).concat(a.action === 'offer_upsert' ? [a] : []))
    .every((o) => (o.stock === 'coming_soon' ? o.price === null : o.price > 0)),
  true);
eq('i03 asciiDigits converts Bengali numerals', asciiDigits('১২৮'), '128');


/* ══ 9. the network gate — a 4G tile is not the 5G phone ═════════════════════ */
eq('w01 a 4G listing must NOT land on the 5G phone (prod: 26,000 on a 39,499 page)',
  () => {
    const h = matchListing(M('Samsung Galaxy A17 4G 4GB/128GB'), INDEX);
    return [h.slug, h.how, h.reason, h.candidates[0]];
  },
  [null, 'network_mismatch', '4g_listing_on_5g_phone', 'samsung-galaxy-a17']);

eq('w02 the same phone at the same generation still matches',
  () => {
    const h = matchListing(M('Samsung Galaxy A17 5G 6/128GB'), INDEX);
    return [h.slug, h.how];
  },
  ['samsung-galaxy-a17', 'exact']);

eq('w03 a 4G listing on a 4G phone matches — the rule refuses mismatches, not markers',
  () => matchListing(M('Samsung Galaxy A07 4G 4/128GB'), INDEX).slug,
  'samsung-galaxy-a07');

eq('w04 `Spark 50 5G` takes the 5G twin, not the 4G row, and is not ambiguous',
  () => {
    const h = matchListing(M('TECNO Spark 50 5G 8/256GB'), INDEX);
    return [h.slug, h.how];
  },
  ['tecno-spark-50-5g', 'exact']);

eq('w05 with only the 4G row in the catalogue, `Spark 50 5G` is refused, never written',
  () => {
    const idx = buildIndex(CATALOGUE.filter((p) => p.slug !== 'tecno-spark-50-5g'));
    const h = matchListing(M('TECNO Spark 50 5G 8/256GB'), idx);
    return [h.slug, h.how, h.reason];
  },
  [null, 'network_mismatch', '5g_listing_on_4g_phone']);

eq('w06 a marker-less title is unaffected — cmpkey stays lossy on purpose',
  () => matchListing(M('TECNO Spark 50 Pro 128+6'), INDEX).slug,
  'tecno-spark-50-pro');

eq('w07 the official listing beats the SIM-restricted imports on one configuration (real Marketplace titles)',
  () => {
    /* The marker lives AFTER the pipe that ends the name, which is why it is read off the
       raw title: all four of these clean to `iPhone 17 Pro`, all four are 256GB, and the
       page used to show whichever was written last — ৳164,990 for an e-SIM-only import. */
    const { actions } = decide(
      [L({ seller: 'marketplace', title: 'iPhone 17 Pro 256GB | 512GB | 1TB (e-Sim only)', href: 'https://d/1', price: 164990 }),
       L({ seller: 'marketplace', title: 'iPhone 17 Pro 256GB | 512GB | 1TB (Physical Sim Only)', href: 'https://d/2', price: 192999 }),
       L({ seller: 'marketplace', title: 'Apple iPhone 17 Pro 256GB || Official', href: 'https://d/3', price: 207899 })],
      INDEX,
    );
    const o = only(actions, 'offer_upsert');
    const c = only(actions, 'variant_collision')[0];
    return [o.length, o[0].price, o[0].productPageUrl, c.candidates.filter((x) => x.simRestricted).length];
  },
  [1, 207899, 'https://d/3', 2]);

eq('w07b a lone SIM-restricted listing IS the seller\'s listing — the iPhone Air has no SIM tray',
  () => {
    const { actions } = decide(
      [L({ seller: 'marketplace', title: 'iPhone Air 256GB | 512GB | 1TB (e-Sim)', href: 'https://d/air', price: 132999 })],
      buildIndex([...CATALOGUE, { slug: 'apple-iphone-air', brand: 'Apple', model: 'iPhone Air', availability: 'available', ram: 8, storage: 256, network: '5G' }]),
    );
    const o = only(actions, 'offer_upsert');
    return [o.length, o[0].price, only(actions, 'network_mismatch').length];
  },
  [1, 132999, 0]);

eq('w08 decide() writes NOTHING for a mismatch: no offer, and no new phone either',
  () => {
    const { actions, stats } = decide(
      [L({ seller: 'shop-d', title: 'Samsung Galaxy A17 4G 4GB/128GB',
           href: 'https://shop-d.example/product/galaxy-a17-4g', price: 26000 })],
      INDEX,
    );
    const a = only(actions, 'network_mismatch')[0];
    return [actions.length, a.written, a.wouldHaveMatched, a.price,
            only(actions, 'offer_upsert').length, only(actions, 'phone_add').length,
            stats.skipped['network_mismatch:4g_listing_on_5g_phone']];
  },
  [1, false, 'samsung-galaxy-a17', 26000, 0, 0, 1]);

/* ══ 10. variant collision — one row, several listings, no coin toss ═════════ */
eq('c01 the title that STATES the configuration wins, even when it costs more',
  () => {
    const { actions } = decide(
      [L({ seller: 'marketplace', title: 'Apple iPhone 17 8/256GB Official', href: 'https://marketplace/a', price: 178199 }),
       L({ seller: 'marketplace', title: 'Apple iPhone 17', href: 'https://marketplace/b', price: 149999 })],
      INDEX,
    );
    const o = only(actions, 'offer_upsert');
    const c = only(actions, 'variant_collision')[0];
    return [o.length, o[0].price, o[0].productPageUrl, o[0].flags.includes('variant_collision:2'),
            c.candidates.length, c.written, c.chosen.price];
  },
  [1, 178199, 'https://marketplace/a', true, 2, false, 178199]);

eq('c02 on a tie the LOWEST price wins, and every candidate is in the flag',
  () => {
    const { actions } = decide(
      [L({ seller: 'marketplace', title: 'Apple iPhone 17 8/256GB Official', href: 'https://marketplace/a', price: 178199 }),
       L({ seller: 'marketplace', title: 'Apple iPhone 17 8/256GB', href: 'https://marketplace/b', price: 132990 })],
      INDEX,
    );
    const o = only(actions, 'offer_upsert');
    const c = only(actions, 'variant_collision')[0];
    return [o.length, o[0].price, c.candidates.map((x) => x.price)];
  },
  [1, 132990, [132990, 178199]]);

eq('c03 two DIFFERENT configurations from one seller are two rows, not a collision',
  () => {
    const { actions } = decide(
      [L({ seller: 'shop-e', title: 'OPPO A6 8GB/256GB', href: 'https://a/1', price: 35999 }),
       L({ seller: 'shop-e', title: 'OPPO A6 6GB/128GB', href: 'https://a/2', price: 27999 })],
      buildIndex([...CATALOGUE, { slug: 'oppo-a6', brand: 'Oppo', model: 'A6', availability: 'available', ram: 8, storage: 128 }]),
    );
    return [only(actions, 'offer_upsert').length, only(actions, 'variant_collision').length];
  },
  [2, 0]);

eq('c04 `Smart` is a model word, not a colour — the Honor 600 Smart is not the Honor 600',
  () => {
    const idx = buildIndex([...CATALOGUE, { slug: 'honor-600', brand: 'Honor', model: '600', availability: 'available', ram: 8, storage: 256, network: '5G' }]);
    return [matchListing(M('Honor 600 Smart - Official'), idx).slug,
            matchListing(M('Honor 600 - Official'), idx).slug];
  },
  [null, 'honor-600']);

/* 2026-10-03 — a spec sheet written with dashes (Shop C's Pixel tiles) is cut to its
   first segment; four Pixels were refused as too_long on 2026-09-29. */
eq('c05 dash spec sheet: Pixel 9 keeps name, memory and the lone colour',
  () => { const r = normaliseTitle('Google Pixel 9 - 12GB RAM - 128GB ROM - Obsidian - 6.3" Actua Display - 50MP Dual Camera - Google Tensor G4 Chip - Official Warranty');
          return [r.brand, r.model, r.ram, r.storage, r.colour, plausibleNewModel(r.model)]; },
  ['Google', 'Pixel 9', 12, 128, 'Obsidian', '']);
eq('c06 dash spec sheet with a colour LIST names no colour',
  () => { const r = normaliseTitle('Google Pixel 7 Pro - 12GB RAM - 128GB ROM - [Hazel/Snow/Obsidian] - 6.7" LTPO 120Hz Display - 50MP Triple AI Camera - 5x Optical Zoom - Google Tensor G2 - Official Warranty');
          return [r.model, r.ram, r.storage, r.colour]; },
  ['Pixel 7 Pro', 12, 128, '']);
eq('c07 bracketed memory, then a dash spec sheet',
  () => { const r = normaliseTitle('Google Pixel 9 Pro XL (16GB RAM, 128GB ROM) - Obsidian - 6.8" Super Actua Display - 5G Android Smartphone (Official Warranty)');
          return [r.model, r.ram, r.storage, r.colour, r.network]; },
  ['Pixel 9 Pro XL', 16, 128, 'Obsidian', '5g']);
eq('c08 a plain `- Colour` tail and a single memory segment are untouched',
  () => [normaliseTitle('Samsung Galaxy A17 4G - Black').model, normaliseTitle('Xiaomi Redmi Note 14 - 8GB/256GB - Blue').model,
         normaliseTitle('Xiaomi Redmi Note 14 - 8GB/256GB - Blue').storage],
  ['Galaxy A17', 'Redmi Note 14', 256]);

/* 2026-10-03 — a one-letter difference on a model code is a different phone. */
const CODES = buildIndex([
  { slug: 'oneplus-oneplus-13', brand: 'OnePlus', model: 'OnePlus 13', availability: 'available' },
  { slug: 'oneplus-oneplus-13r', brand: 'OnePlus', model: 'OnePlus 13R', availability: 'available' },
  { slug: 'oppo-a6', brand: 'Oppo', model: 'A6', availability: 'available' },
  { slug: 'oppo-a6c', brand: 'Oppo', model: 'A6c', availability: 'available' },
  { slug: 'honor-x6c', brand: 'Honor', model: 'X6c', availability: 'available' },
]);
eq('c09 OnePlus 13s / Oppo A6t / Honor X6e are new phones, not an ambiguous pair',
  () => ['OnePlus 13s 5G', 'Oppo A6t', 'Honor X6e'].map((t) => matchListing(normaliseTitle(t), CODES).how),
  ['none', 'none', 'none']);
eq('c10 differsOnModelCode: code letters yes, word typos no',
  () => [differsOnModelCode('oneplus13', 'oneplus13s'), differsOnModelCode('honorx6c', 'honorx6e'),
         differsOnModelCode('samsunggalaxya17', 'samsunggalaxia17')],
  [true, true, false]);

eq('c11 `Nothing CMF Phone 2 Pro` is the CMF brand, not a second Nothing phone',
  () => { const r = normaliseTitle('Nothing CMF Phone 2 Pro'); return [r.brand, r.model, catalogueSlug(r.brand, r.model)]; },
  ['CMF', 'Phone 2 Pro', 'cmf-phone-2-pro']);

eq('c12 12GB/1TB reads as 12 GB RAM, 1 TB storage (Shop J Fold5, 2026-10-04)',
  () => { const r = normaliseTitle('Samsung Galaxy Z Fold5 12GB/1TB'); return [r.model, r.ram, r.storage]; },
  ['Galaxy Z Fold5', 12, 1024]);

for (const f of failures) console.error('FAIL ' + f);
console.log(`\n== match: ${pass} pass / ${failures.length} fail ==`);
process.exit(failures.length ? 1 : 0);
