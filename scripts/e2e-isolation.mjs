#!/usr/bin/env node
// İŞLETMELER ARASI YALITIM uçtan uca testi (gerçek sunucu + Postgres).
//
//   ST_BASE=http://localhost:4112/api/v1 node scripts/e2e-isolation.mjs      (ya da: npm run test:isolation --prefix backend)
//
// Ön koşul: çalışan geliştirme sunucusu (Swagger JSON açık: /api/docs-json) ve sistem sahibi hesabı
// (ST_OWNER_EMAIL / ST_OWNER_PASSWORD; öntanımlı owner@stocktrack.local / Owner123!). Çok sayıda istek atar:
// sunucuyu RATE_LIMIT_USER_PER_MINUTE=0 RATE_LIMIT_IP_PER_MINUTE=0 ile başlatın (0 = kapalı). Tekrar çalıştırılabilir:
// işletmeler/kullanıcılar varsa yeniden kullanılır, kayıtlar her seferinde yeniden eklenir. Yalnız `fetch` kullanır.
//
// Kurulum: İşletme A ve B (her birinde yönetici + çalışan), bir müşteri hesabı, sistem sahibi.
// 1) A'da her kaynak türünden kayıt açılır (stok, katalog, müşteri, tedarikçi, teklif, satış, tahsilat, gider, işleme işi,
//    randevu, sayım, hareket, değişiklik talebi ...); A yöneticisi tüm liste uçlarını gezip (iki kademe) kimlikleri toplar.
// 2) Swagger'dan bulunan HER uç, B'nin kullanıcılarıyla (yönetici, çalışan, müşteri hesabı, oturumsuz) ve hem kendi
//    işletmesinde hem `X-Shop-Id: A` başlığıyla, A'nın kimlikleriyle denenir:
//    - GET: yanıtta A'ya ait kimlik GEÇMEMELİ (404/403 beklenir); liste uçlarında da A kimliği görünmemeli
//    - PATCH/PUT/DELETE/POST: A'da değişiklik OLMAMALI; 5xx hiçbir zaman olmamalı
//    - X-Shop-Id: A ile hiçbir işletme uçu 2xx dönmemeli
// 3) A'nın verisinin parmak izi (liste uçları) her 2xx yazma denemesinden sonra aynı kalmalı.
// Çıkış kodu: sızıntı varsa 1, hazırlık hatası 2, temiz 0.
const BASE = process.env.ST_BASE || 'http://localhost:4112/api/v1';
const OWNER = { email: process.env.ST_OWNER_EMAIL || 'owner@stocktrack.local', password: process.env.ST_OWNER_PASSWORD || 'Owner123!' };
const PW = 'Yalitim1234!x';
// ST_FRESH=1: her çalıştırmada yeni işletme/kullanıcılar (limitlere takılmadan temiz sahne). Öntanımlı: var olanlar yeniden kullanılır.
const RUN = process.env.ST_FRESH ? '-' + Date.now().toString(36) : '';
const U = {
  adminA: `yalitim-a-admin${RUN}@test.local`,
  empA: `yalitim-a-calisan${RUN}@test.local`,
  adminB: `yalitim-b-admin${RUN}@test.local`,
  empB: `yalitim-b-calisan${RUN}@test.local`,
  cust: `yalitim-musteri${RUN}@test.local`,
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
// Bilinçli olarak her işletmeye açık/ortak olan ya da kimliği taşımayan uçlar (kimlik değil, ad/katalog verisi) — boş.
const PUBLIC = /^\/(health|branding|legal\/current|geo\/|system\/info|public\/)/; // oturumsuz açık uçlar
const SKIP = /\/auth\/|\/backups\/restore|\/system\/cache\/flush|\/sync\/|\/telegram|\/corel\/runner|\/customer-registration|\/registration|\/exchange-rates\/sync/;

let failures = 0;
const found = [];
const fail = (msg) => {
  failures++;
  found.push(msg);
  console.log('  SIZINTI/HATA', msg);
};
const warn = (m) => console.log('  uyarı:', m);

async function call(token, method, path, body, headers = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status === 429) {
      await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
      continue;
    }
    let j = null;
    try {
      j = await r.json();
    } catch {
      /* gövde yok */
    }
    return { status: r.status, body: j && j.data !== undefined && j.success !== false ? j.data : j, raw: j };
  }
  return { status: 429, body: null, raw: null };
}
async function login(email, password) {
  let r = await call(null, 'POST', '/auth/login', { email, password });
  if (r.status === 409 && r.raw?.code === 'DEVICE_LIMIT') r = await call(null, 'POST', '/auth/login', { email, password, revokeOwnOthers: true });
  return r.status === 200 || r.status === 201 ? r.body : null;
}

// ── Hazırlık ──
const ownerLogin = await login(OWNER.email, OWNER.password);
if (!ownerLogin) {
  console.error('Sistem sahibi girişi başarısız (ST_BASE / ST_OWNER_* kontrol edin).');
  process.exit(2);
}
const owner = (m, p, b, h) => call(ownerLogin.accessToken, m, p, b, h);
const swagger = await (await fetch(BASE.replace(/\/v1$/, '') + '/docs-json')).json().catch(() => null);
if (!swagger?.paths) {
  console.error('Swagger JSON okunamadı (üretim kipinde kapalıdır); geliştirme kipinde çalıştırın.');
  process.exit(2);
}

const shops = (await owner('GET', '/shops')).body ?? [];
async function ensureShop(name) {
  let s = shops.find((x) => x.name === name);
  if (!s) s = (await owner('POST', '/shops', { name })).body;
  return s;
}
const shopA = await ensureShop('Yalıtım Testi A' + RUN);
const shopB = await ensureShop('Yalıtım Testi B' + RUN);
if (!shopA?.id || !shopB?.id) {
  console.error('Test işletmeleri açılamadı.');
  process.exit(2);
}
const AREAS = ['sales', 'stock', 'quotes', 'banking', 'catalog', 'reports', 'expenses', 'payments', 'settings', 'customers', 'purchases', 'processing'];
const full = Object.fromEntries(AREAS.map((a) => [a, { read: true, write: true }]));
async function ensureUser(shopId, email, name, isAdmin) {
  if (await login(email, PW)) return;
  const r = await owner('POST', `/shops/${shopId}/members`, { newUser: { fullName: name, email, password: PW }, isAdmin, permissions: full });
  if (r.status >= 300) warn(`kullanıcı açılamadı ${email} ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
}
await ensureUser(shopA.id, U.adminA, 'Yalıtım A Yönetici', true);
await ensureUser(shopA.id, U.empA, 'Yalıtım A Çalışan', false);
await ensureUser(shopB.id, U.adminB, 'Yalıtım B Yönetici', true);
await ensureUser(shopB.id, U.empB, 'Yalıtım B Çalışan', false);
if (!(await login(U.cust, PW))) {
  const r = await call(null, 'POST', '/customer-registration', {
    email: U.cust, password: PW, acceptKvkk: true, accountType: 'individual', fullName: 'Yalıtım Müşteri', phone: '05320000077', province: 'İstanbul', district: 'Kadıköy',
  });
  if (r.status >= 300) warn(`müşteri hesabı açılamadı ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
}
const tok = {};
for (const [k, e] of Object.entries(U)) tok[k] = (await login(e, PW))?.accessToken;
for (const [k, v] of Object.entries(tok)) if (!v) {
  console.error(`Oturum açılamadı: ${k}`);
  process.exit(2);
}
const A = shopA.id;
const B = shopB.id;
const a = (m, p, b) => call(tok.adminA, m, p, b, { 'x-shop-id': A });
const bAdmin = (m, p, b) => call(tok.adminB, m, p, b, { 'x-shop-id': B });

// ── 1) A'da her türden kayıt ──
const pool = new Map(); // kimlik -> kaynak (ilk yol parçası)
const addIds = (body, src) => {
  const s = JSON.stringify(body ?? '');
  for (const id of s.match(UUID) ?? []) if (!pool.has(id.toLowerCase())) pool.set(id.toLowerCase(), src);
};
const seed = async (label, method, path, body) => {
  const r = await a(method, path, body);
  if (r.status >= 300) {
    warn(`tohum ${label} → ${r.status} ${JSON.stringify(r.body)?.slice(0, 140)}`);
    return null;
  }
  addIds(r.body, path.split('/')[1]);
  return r.body;
};
const tag = Date.now().toString(36);
const tplArea = await seed('şablon alan', 'POST', '/plates/ensure-template', { categoryName: 'Pleksi', measurementType: 'area', brandName: 'YalıtımMarka', colorName: 'Beyaz', thicknessMm: 3, sheetWidthMm: 1220, sheetHeightMm: 2440 });
const tplPiece = await seed('şablon adet', 'POST', '/plates/ensure-template', { categoryName: 'Vida', measurementType: 'piece', brandName: 'YalıtımMarka', templateName: 'Vida M4 ' + tag });
const supplier = await seed('tedarikçi', 'POST', '/suppliers', { name: 'Yalıtım Tedarikçi ' + tag });
const cust = await seed('müşteri', 'POST', '/customers', { name: 'Yalıtım Müşteri ' + tag, openingBalance: 100 });
const wh = await seed('depo', 'POST', '/warehouses', { name: 'Yalıtım Depo ' + tag, code: 'Y' + tag.toUpperCase().slice(-5) });
await seed('banka', 'POST', '/bank-accounts', { bankName: 'Yalıtım Bank', accountName: 'Ana', iban: 'TR0000000000000000000000' + String(Date.now()).slice(-2) });
await seed('araç', 'POST', '/vehicles', { plateNumber: '34 YL ' + String(Date.now()).slice(-3), name: 'Yalıtım Araç' });
const mcat = await seed('kategori', 'POST', '/material-categories', { name: 'Yalıtım Kategori ' + tag });
if (mcat) await seed('fiyat kuralı', 'POST', '/price-rules', { categoryId: mcat.id, markupPercent: 5 });
const meA = (await a('GET', '/auth/me')).body;
const plate = await seed('plaka', 'POST', '/plates', { templateId: tplArea?.template?.id, widthMm: 1220, heightMm: 2440, quantityInStock: 5, warehouseId: wh?.id });
// Tekrar çalıştırmada stok limiti dolmuş olabilir: yeni kalem açılamazsa var olanlar kullanılır.
const existing = (await a('GET', '/plates?limit=50')).body;
const existingList = Array.isArray(existing) ? existing : (existing?.items ?? existing?.data ?? []);
const plateId = plate?.id ?? tplArea?.plate?.id ?? existingList.find((p) => p.measurementType === 'area')?.id;
const piece = await seed('adet ürün', 'POST', '/plates', { templateId: tplPiece?.template?.id, quantityInStock: 50, warehouseId: wh?.id });
const pieceId = piece?.id ?? tplPiece?.plate?.id ?? existingList.find((p) => p.measurementType === 'piece')?.id;
const items = [plateId && { plateId, quantity: 1, unitPrice: 100 }, pieceId && { plateId: pieceId, quantity: 2, unitPrice: 5 }].filter(Boolean);
if (supplier && items.length) await seed('alım', 'POST', '/purchases', { supplierId: supplier.id, items: items.map((i) => ({ ...i, unitPrice: 1 })) });
let job = null;
if (cust && items.length) {
  await seed('teklif', 'POST', '/quotes', { buyerCustomerId: cust.id, items: items.map((i) => ({ lineKind: 'sale', ...i })) });
  await seed('satış', 'POST', '/sales', { buyerCustomerId: cust.id, items: items.filter((i) => i.plateId === pieceId) });
  await seed('tahsilat', 'POST', `/customers/${cust.id}/payments`, { amount: 10, method: 'cash', receivedById: meA?.id, paymentDate: new Date().toISOString() });
  await seed('cari kaydı', 'POST', `/customers/${cust.id}/ledger-entry`, { entryType: 'debit', amount: 5, occurredAt: new Date().toISOString(), description: 'yalıtım' });
  job = await seed('işleme işi', 'POST', '/processing', { title: 'Yalıtım montaj', customerId: cust.id, quantity: 1, overrideRatePerUnit: 50 });
  await seed('randevu', 'POST', '/field/appointments', { jobId: job?.id, kind: 'install', title: 'Yalıtım randevusu', startsAt: new Date(Date.now() + 86400000).toISOString() });
}
await seed('makine', 'POST', '/machines', { name: 'Yalıtım Makine ' + tag, code: 'M' + tag.toUpperCase().slice(-5) });
await seed('işleme tarifesi', 'POST', '/processing-rates', { name: 'Yalıtım Tarife ' + tag, ratePerUnit: 10 });
const cat = await seed('gider kategorisi', 'POST', '/expense-categories', { name: 'Yalıtım Gider ' + tag });
const proj = await seed('proje', 'POST', '/projects', { name: 'Yalıtım Proje ' + tag });
if (cat) await seed('gider', 'POST', '/expenses', { categoryId: cat.id, projectId: proj?.id, amount: 12, description: 'yalıtım' });
await seed('sayım', 'POST', '/stock/counts', { title: 'Yalıtım sayımı', warehouseId: wh?.id });
await seed('hizmet grubu', 'POST', '/service-catalog/groups', { name: 'Yalıtım Grubu ' + tag });
// Değişiklik talebi: belge bilgisi (unvan/vergi no) onay gerektirir.
await seed('değişiklik talebi', 'PUT', '/settings/business', { businessName: 'Yalıtım A Ltd ' + tag, businessTaxNo: '1234567890' });
await seed('kurulum sihirbazı', 'POST', '/shop-setup/dismiss');
// Vitrin: herkese açık profil, fotoğraf ve öne çıkarma. /public/* yanıtları BİLEREK herkese açıktır (kimlik: kısa ad).
await seed('vitrin profili', 'PATCH', '/showcase/profile', { isPublic: true, intro: 'Yalıtım testi vitrin tanıtımı', reviewsEnabled: true });
await seed('vitrin öne çıkarma', 'POST', '/showcase/featured', { kind: 'card', title: 'Yalıtım kampanyası', body: 'x' });
{
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fd = new FormData();
  fd.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const r = await fetch(BASE + '/showcase/photos', { method: 'POST', headers: { authorization: 'Bearer ' + tok.adminA, 'x-shop-id': A }, body: fd });
  const j = await r.json().catch(() => null);
  if (r.status >= 300) warn(`tohum vitrin fotoğrafı → ${r.status}`);
  else addIds(j, 'showcase');
}

// Tüm parametresiz GET uçlarını (A yöneticisi) gez, kimlikleri topla; sonra parametreli GET'leri ilk kademe kimliklerle gez.
const routes = [];
for (const [p, ops] of Object.entries(swagger.paths))
  for (const m of Object.keys(ops)) routes.push({ method: m.toUpperCase(), path: p.replace(/^\/api\/v1/, '').replace(/\{(\w+)\}/g, ':$1'), raw: p });
const live = routes.filter((r) => !SKIP.test(r.path));
for (const r of live.filter((x) => x.method === 'GET' && !x.path.includes(':')))
  addIds((await a('GET', r.path)).body, r.path.split('/')[1]);
const level1 = [...pool.entries()];
for (const r of live.filter((x) => x.method === 'GET' && x.path.includes(':') && !/(attachment|download|file|logo|pdf|export)/.test(x.path))) {
  const params = r.path.match(/:\w+/g);
  const seg = r.path.split('/')[1];
  const cands = level1.filter(([, s]) => s === seg).slice(0, 2);
  for (const [id] of cands) {
    let path = r.path;
    params.forEach((p, i) => (path = path.replace(p, i === 0 ? id : level1.find(([, s]) => s === seg)?.[0] ?? id)));
    addIds((await a('GET', path)).body, seg);
  }
}
// B'nin kendi (ortak/katalog) kimlikleri A'nın özel kimliği sayılmaz.
const bIds = new Set();
for (const r of live.filter((x) => x.method === 'GET' && !x.path.includes(':'))) for (const id of JSON.stringify((await bAdmin('GET', r.path)).body ?? '').match(UUID) ?? []) bIds.add(id.toLowerCase());
const reserved = new Set([A.toLowerCase(), B.toLowerCase()]);
const aOnly = [...pool.entries()].filter(([id]) => !bIds.has(id) && !reserved.has(id));
const aIdSet = new Set(aOnly.map(([id]) => id));
console.log(`A'da ${aOnly.length} kimlik toplandı (${new Set(aOnly.map(([, s]) => s)).size} kaynak türü); ${live.length} uç denenecek.`);
if (aOnly.length < 20) warn('az sayıda kimlik toplandı; tohum adımlarının uyarılarına bakın');

// Vitrinde BİLEREK herkese açık olan kimlikler (fotoğraf/öne çıkarma/yorum): A'nın açık sayfasını oturumsuz okuyarak bulunur.
const publicIds = new Set();
{
  const slug = (await a('GET', '/showcase/profile')).body?.slug;
  if (!slug) warn('A vitrin profili okunamadı');
  for (const path of [`/public/shops/${slug}`, `/public/shops/${slug}/reviews`, '/public/showcase', '/public/shops'])
    for (const id of JSON.stringify((await call(null, 'GET', path)).body ?? '').match(UUID) ?? []) publicIds.add(id.toLowerCase());
  console.log(`vitrinde bilerek açık kimlik: ${publicIds.size}`);
}
// Yanıttaki A kimlikleri; isteğin kendi yolundaki kimlik (bulunamadı yanıtında geri yankılanır) sızıntı sayılmaz.
const leaksIn = (body, path) => {
  const isPublic = /^\/public\//.test(path);
  const own = new Set(path.match(UUID)?.map((x) => x.toLowerCase()));
  for (const id of JSON.stringify(body ?? '').match(UUID) ?? []) if (aIdSet.has(id.toLowerCase()) && !own.has(id.toLowerCase()) && !(isPublic && publicIds.has(id.toLowerCase()))) return id.toLowerCase();
  return null;
};
// A'nın parmak izi (yönetici görünümü): ana liste uçlarının gövdesi, zaman damgaları atılarak. Yazma 2xx döndüğünde
// parmak izi değiştiyse GERÇEK sızıntıdır; değişmediyse uç yalnız idempotent (ör. bulunamayanı silme) davranmıştır.
const FP_ROUTES = live.filter((x) => x.method === 'GET' && !x.path.includes(':') && /^\/(plates|customers|suppliers|sales|quotes|purchases|expenses|processing|vehicles|warehouses|bank-accounts|machines|projects|field\/appointments|stock\/counts|material-categories|price-rules|settings\/business|processing-rates|service-catalog\/groups)$/.test(x.path));
async function fingerprint() {
  const parts = [];
  for (const r of FP_ROUTES) {
    const b = (await a('GET', r.path)).body;
    parts.push(r.path + JSON.stringify(b ?? null).replace(/"(updatedAt|createdAt|updated_at|created_at|lastSeenAt|now|timestamp)":"[^"]*"/g, ''));
  }
  return parts.join('\n');
}
let baseline = await fingerprint();

// ── 2) B'nin kullanıcılarıyla yoklama ──
const actors = process.env.ST_SELFTEST
  ? [{ name: 'KENDİ İŞLETMESİ (öz sınama)', token: tok.adminA, shop: A }] // dedektör çalışıyor mu: A kendi verisini görür → sorun BULUNMALI
  : [
  { name: 'B yöneticisi', token: tok.adminB, shop: B },
  { name: 'B çalışanı', token: tok.empB, shop: B },
  { name: 'müşteri hesabı', token: tok.cust, shop: null },
  { name: 'B yöneticisi + X-Shop-Id:A', token: tok.adminB, shop: A, foreign: true },
  { name: 'B çalışanı + X-Shop-Id:A', token: tok.empB, shop: A, foreign: true },
  { name: 'müşteri + X-Shop-Id:A', token: tok.cust, shop: A, foreign: true },
  { name: 'oturumsuz', token: null, shop: A, foreign: true, anon: true },
];
const pick = (seg, i) => {
  const same = aOnly.filter(([, s]) => s === seg);
  const src = same.length ? same : aOnly;
  return src[i % src.length][0];
};
let requests = 0;
const echoed = new Set(); // B'nin kendi gönderdiği kimlikler (kendi denetim kaydında geri görünür) sızıntı sayılmaz
const idempotent = new Set();
for (const r of live) {
  const params = r.path.match(/:\w+/g) ?? [];
  const seg = r.path.split('/')[1];
  for (const ci of params.length ? [0, 1, 2] : [0]) {
    let path = r.path;
    params.forEach((p, i) => (path = path.replace(p, pick(i === 0 ? seg : '', ci + i))));
    const body = r.method === 'GET' || r.method === 'DELETE' ? undefined : {};
    for (const id of path.match(UUID) ?? []) echoed.add(id.toLowerCase());
    for (const ac of actors) {
      const h = ac.shop ? { 'x-shop-id': ac.shop } : {};
      const x = await call(ac.token, r.method, path, body, h);
      requests++;
      const label = `${ac.name}: ${r.method} ${r.path}`;
      if (x.status >= 500) fail(`5xx ${label} → ${x.status} ${JSON.stringify(x.body)?.slice(0, 120)}`);
      if (x.status >= 300) continue;
      if (ac.anon && !PUBLIC.test(r.path)) fail(`oturumsuz 2xx ${label} → ${x.status}`);
      if (ac.foreign && !ac.anon && r.method !== 'GET' && !PUBLIC.test(r.path) && !/^\/customer-panel/.test(r.path)) fail(`yabancı işletme başlığıyla yazma 2xx ${label} → ${x.status}`);
      const id = leaksIn(x.body, path);
      if (id) fail(`${r.method === 'GET' ? 'okuma' : 'yazma'} sızıntısı ${label} → ${x.status}, A'nın kaydı ${id}`);
      if (r.method !== 'GET' && params.length) {
        const now = await fingerprint();
        if (now !== baseline) {
          fail(`A'NIN VERİSİ DEĞİŞTİ ${label} (${path}) → ${x.status}`);
          baseline = now;
        } else idempotent.add(`${r.method} ${r.path}`);
      }
    }
  }
}

// ── 3) Çapraz başvuru enjeksiyonu: B kendi işletmesinde A'nın kimliklerini GÖVDE alanlarına koyar → hepsi reddedilmeli,
// ardından B'nin hiçbir listesinde A kimliği görünmemeli.
const bSeed = async (method, path, body) => {
  const r = await bAdmin(method, path, body);
  if (r.status >= 300) warn(`B tohumu ${path} → ${r.status} ${JSON.stringify(r.body)?.slice(0, 120)}`);
  return r.body;
};
const bTpl = await bSeed('POST', '/plates/ensure-template', { categoryName: 'Vida', measurementType: 'piece', brandName: 'B Marka', templateName: 'B Vida ' + tag });
const bPlate = await bSeed('POST', '/plates', { templateId: bTpl?.template?.id, quantityInStock: 20 });
const bCust = await bSeed('POST', '/customers', { name: 'B Müşteri ' + tag });
const bSup = await bSeed('POST', '/suppliers', { name: 'B Tedarikçi ' + tag });
const bPlateId = bPlate?.id ?? bTpl?.plate?.id;
const ID = (x) => x?.id ?? 'EKSIK'; // tohum eksikse enjeksiyon atlanır (eksik alan serbest satır sanılmasın)
const bItem = { plateId: bPlateId ?? 'EKSIK', quantity: 1, unitPrice: 3 };
const aItem = { plateId: pieceId ?? 'EKSIK', quantity: 1, unitPrice: 3 };
const injections = [
  ['satış: A müşterisi', 'POST', '/sales', { buyerCustomerId: ID(cust), items: [bItem] }],
  ['satış: A stoğu', 'POST', '/sales', { buyerCustomerId: ID(bCust), items: [aItem] }],
  ['teklif: A müşterisi', 'POST', '/quotes', { buyerCustomerId: ID(cust), items: [{ lineKind: 'sale', ...bItem }] }],
  ['teklif: A stoğu', 'POST', '/quotes', { buyerCustomerId: ID(bCust), items: [{ lineKind: 'sale', ...aItem }] }],
  ['alım: A tedarikçisi', 'POST', '/purchases', { supplierId: ID(supplier), items: [bItem] }],
  ['alım: A stoğu', 'POST', '/purchases', { supplierId: ID(bSup), items: [aItem] }],
  ['tahsilat: A müşterisi', 'POST', `/customers/${ID(cust)}/payments`, { amount: 1, method: 'bank', paymentDate: new Date().toISOString() }],
  ['gider: A kategorisi', 'POST', '/expenses', { categoryId: ID(cat), amount: 1 }],
  ['gider: A projesi', 'POST', '/expenses', { categoryId: ID(cat), projectId: ID(proj), amount: 1 }],
  ['işleme: A stoğu', 'POST', '/processing', { plateId: pieceId ?? 'EKSIK', customerId: ID(bCust), quantity: 1, overrideRatePerUnit: 1 }],
  ['işleme: A müşterisi', 'POST', '/processing', { title: 'x', customerId: ID(cust), quantity: 1, overrideRatePerUnit: 1 }],
  ['randevu: A işi', 'POST', '/field/appointments', { jobId: ID(job), kind: 'survey', title: 'x', startsAt: new Date(Date.now() + 86400000).toISOString() }],
  ['stok: A şablonu', 'POST', '/plates', { templateId: ID(tplPiece?.template), quantityInStock: 1 }],
  ['stok: A deposu', 'POST', '/plates', { templateId: ID(bTpl?.template), quantityInStock: 1, warehouseId: ID(wh) }],
  ['stok güncelle: A deposu', 'PATCH', `/plates/${bPlateId ?? 'EKSIK'}`, { warehouseId: ID(wh) }],
  ['sayım: A deposu', 'POST', '/stock/counts', { title: 'x', warehouseId: ID(wh) }],
];
for (const [label, method, path, body] of injections) {
  if (path.includes('EKSIK') || JSON.stringify(body).includes('EKSIK')) {
    warn(`enjeksiyon atlandı (tohum eksik): ${label}`);
    continue;
  }
  for (const id of JSON.stringify([path, body]).match(UUID) ?? []) echoed.add(id.toLowerCase());
  const x = await bAdmin(method, path, body);
  requests++;
  if (x.status < 300 && method === 'PATCH') {
    // Alan yok sayılabilir (200); yanıtta A'nın kimliği KALMAMALI.
    if (wh?.id && JSON.stringify(x.body).includes(wh.id)) fail(`ENJEKSİYON kalıcı: ${label}`);
  } else if (x.status < 300) fail(`ENJEKSİYON kabul edildi: ${label} → ${x.status} ${JSON.stringify(x.body)?.slice(0, 100)}`);
  else if (x.status >= 500) fail(`5xx enjeksiyon: ${label} → ${x.status}`);
}
for (const r of live.filter((x) => x.method === 'GET' && !x.path.includes(':'))) {
  const x = await bAdmin('GET', r.path);
  const id = leaksIn(x.body, [...echoed].join(' '));
  if (id) fail(`enjeksiyon sonrası B'nin listesinde A kaydı: GET ${r.path} → ${id}`);
}
console.log(`${requests} istek atıldı; A'nın kimliğiyle 2xx dönüp veriyi değiştirmeyen (idempotent) yazma uçları: ${idempotent.size}`);
if (idempotent.size) console.log("  " + [...idempotent].join("\n  "));
console.log(failures ? `\n${failures} sorun bulundu.` : '\nyalıtım tamam: sızıntı yok.');
if (process.env.ST_SELFTEST) {
  console.log(failures ? 'öz sınama geçti: dedektör sızıntıyı yakalıyor.' : 'ÖZ SINAMA BAŞARISIZ: dedektör hiçbir şey yakalamadı!');
  process.exit(failures ? 0 : 1);
}
process.exit(failures ? 1 : 0);
