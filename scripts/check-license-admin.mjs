#!/usr/bin/env node
// Canlı YETKİ ve LİMİT denetimi: lisans/limit yönetim uçları yalnız sistem sahibine açık olmalı.
//
//   ST_BASE=http://localhost:4110/api/v1 node scripts/check-license-admin.mjs
//
// Ön koşul: çalışan sunucu + LICENSE_SIGNING_KEY tanımlı (oluşturma uçları için) + sistem sahibi hesabı
// (ST_OWNER_EMAIL / ST_OWNER_PASSWORD; öntanımlı owner@stocktrack.local / Owner123!). Test işletmesi/kullanıcıları
// yoksa kendisi açar (tekrar çalıştırılabilir: var olanı kullanır). Yalnız `fetch` kullanır; yeni bağımlılık yok.
//
// Bölümler: 1) rol × uç matrisi (işletme yöneticisi, çalışan, başka işletme yöneticisi, müşteri hesabı, oturumsuz,
// iptal edilmiş oturum, X-Shop-Id başlıklı denemeler → HEPSİ 401/403; yalnız sistem sahibi 2xx)
// 2) işletme tarafından limit/lisans alanı yazma denemeleri etkisiz 3) limit uygulama (STOCK/QUOTE/CUSTOMER_LIMIT, eşzamanlılık).
const BASE = process.env.ST_BASE || 'http://localhost:4110/api/v1';
const OWNER = { email: process.env.ST_OWNER_EMAIL || 'owner@stocktrack.local', password: process.env.ST_OWNER_PASSWORD || 'Owner123!' };
const PW = 'Test1234!x';
const USERS = {
  adminA: { email: 'lisans-a-admin@test.local', name: 'Lisans A Yönetici' },
  empA: { email: 'lisans-a-calisan@test.local', name: 'Lisans A Çalışan' },
  adminB: { email: 'lisans-b-admin@test.local', name: 'Lisans B Yönetici' },
};
const CUSTOMER = { email: 'lisans-musteri@test.local', password: PW };

let failures = 0;
let checks = 0;
const ok = (cond, msg, extra = '') => {
  checks++;
  if (!cond) {
    failures++;
    console.log(`  YANLIŞ  ${msg} ${extra}`);
  }
  return cond;
};

async function call(token, method, path, body, headers = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null;
  try {
    j = await r.json();
  } catch {
    /* gövde yok */
  }
  return { status: r.status, body: j && j.data !== undefined && j.success !== false ? j.data : j, raw: j };
}
async function login(email, password) {
  let r = await call(null, 'POST', '/auth/login', { email, password });
  // Önceki çalıştırmalardan kalan oturumlar cihaz limitini (öntanımlı 2) doldurur: kendi eski oturumlarını kapat.
  if (r.status === 409 && r.raw?.code === 'DEVICE_LIMIT') r = await call(null, 'POST', '/auth/login', { email, password, revokeOwnOthers: true });
  return r.status === 200 || r.status === 201 ? r.body : null;
}

// ── Hazırlık ──
const ownerLogin = await login(OWNER.email, OWNER.password);
if (!ownerLogin) {
  console.error('Sistem sahibi girişi başarısız; ST_OWNER_EMAIL/ST_OWNER_PASSWORD ya da ST_BASE kontrol edin.');
  process.exit(2);
}
const T = ownerLogin.accessToken;
const owner = (m, p, b, h) => call(T, m, p, b, h);

const signer = (await owner('GET', '/platform/licenses/signer')).body;
if (!signer?.configured) {
  console.error('Sunucuda LICENSE_SIGNING_KEY yapılandırılmamış; oluşturma uçları sınanamaz.');
  process.exit(2);
}

const shops = (await owner('GET', '/shops')).body;
const shopA = shops.find((s) => !s.parentShopId && s.name === 'Ana Dükkân') ?? shops.find((s) => !s.parentShopId);
let shopB = shops.find((s) => s.name === 'Lisans Test Dükkânı B');
if (!shopB) shopB = (await owner('POST', '/shops', { name: 'Lisans Test Dükkânı B' })).body;
let shopC = shops.find((s) => s.name === 'Lisans Test Dükkânı C (limit)');
if (!shopC) shopC = (await owner('POST', '/shops', { name: 'Lisans Test Dükkânı C (limit)' })).body;

const AREAS = ['sales', 'stock', 'quotes', 'banking', 'catalog', 'reports', 'expenses', 'payments', 'settings', 'customers', 'purchases', 'processing'];
const fullPerms = Object.fromEntries(AREAS.map((a) => [a, { read: true, write: true }]));
async function ensureUser(shopId, u, isAdmin) {
  if (!(await login(u.email, PW))) {
    const r = await owner('POST', `/shops/${shopId}/members`, { newUser: { fullName: u.name, email: u.email, password: PW }, isAdmin, permissions: isAdmin ? fullPerms : undefined });
    if (r.status >= 300) console.log('  uyarı: kullanıcı açılamadı', u.email, r.status, JSON.stringify(r.body).slice(0, 200));
  }
  if (isAdmin) {
    // İşletme yöneticisi de yazma izinleri açıkken sınanır: reddin nedeni izin değil ROL olsun.
    const ms = (await owner('GET', `/shops/${shopId}/members`)).body ?? [];
    const m = ms.find((x) => (x.email ?? x.user?.email) === u.email);
    if (m) await owner('PATCH', `/shops/${shopId}/members/${m.id}`, { permissions: fullPerms });
  }
}
await ensureUser(shopA.id, USERS.adminA, true);
await ensureUser(shopA.id, USERS.empA, false);
await ensureUser(shopB.id, USERS.adminB, true);
if (!(await login(CUSTOMER.email, CUSTOMER.password))) {
  const r = await call(null, 'POST', '/customer-registration', {
    email: CUSTOMER.email, password: CUSTOMER.password, acceptKvkk: true, accountType: 'individual', fullName: 'Lisans Müşteri',
    phone: '05320000099', province: 'İstanbul', district: 'Kadıköy',
  });
  if (r.status >= 300) console.log('  uyarı: müşteri hesabı açılamadı', r.status, JSON.stringify(r.body).slice(0, 200));
}

const sess = {
  sahip: T,
  isletmeYoneticisi: (await login(USERS.adminA.email, PW))?.accessToken,
  calisan: (await login(USERS.empA.email, PW))?.accessToken,
  digerIsletmeYoneticisi: (await login(USERS.adminB.email, PW))?.accessToken,
  musteriHesabi: (await login(CUSTOMER.email, CUSTOMER.password))?.accessToken,
  oturumsuz: null,
};
// İptal edilmiş oturum: giriş yapıp çıkış (sunucuda oturum kapanır) → eski belge 401 almalı.
const tmp = await login(OWNER.email, OWNER.password);
await call(tmp.accessToken, 'POST', '/auth/logout', { refreshToken: tmp.refreshToken });
sess.iptalEdilmisOturum = tmp.accessToken;
for (const [k, v] of Object.entries(sess)) if (k !== 'oturumsuz' && !v) console.log(`  uyarı: ${k} oturumu açılamadı`);

// ── Sistem sahibi akışı (gerçek kimliklerle) ──
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
// Önceki çalıştırmadan kalan etkin lisans varsa iptal et (tekrar çalıştırılabilirlik).
for (const sh of [shopB, shopC]) {
  const old = (await owner('GET', `/platform/licenses?shopId=${sh.id}&status=active`)).body ?? [];
  for (const l of old) await owner('POST', `/platform/licenses/${l.id}/revoke`, { reason: 'betik temizliği' });
}
const created = await owner('POST', '/platform/licenses', {
  shopId: shopB.id, expiresAt: day(20), limits: { stockItems: 5, pendingQuotes: 1, customers: 3 }, note: 'betik',
});
ok(created.status === 201 || created.status === 200, 'sahip: lisans oluşturma', `(${created.status} ${JSON.stringify(created.body).slice(0, 160)})`);
const lic = created.body;
ok(typeof lic?.id === 'string' && lic?.version === 1, 'oluşturulan lisans kaydı');
const detail = (await owner('GET', `/platform/licenses/${lic.id}`)).body;
ok(detail?.license?.key?.startsWith('STB1.'), 'ayrıntıda imzalı anahtar var');
ok(!JSON.stringify(detail).includes('PRIVATE KEY'), 'yanıtta özel anahtar yok');

// ── 1) Rol × uç matrisi ──
const bodyCreate = { shopId: shopC.id, expiresAt: day(40) };
const endpoints = [
  ['GET', '/platform/licenses/signer'],
  ['GET', '/platform/licenses'],
  ['GET', '/platform/licenses?expiringInDays=30'],
  ['GET', '/platform/licenses/expiring?days=30'],
  ['GET', `/platform/licenses/${lic.id}`],
  ['POST', '/platform/licenses', bodyCreate],
  ['POST', '/platform/licenses/installation', { licensee: 'Yetkisiz', maxBusinesses: 1, expiresAt: day(10), features: null }],
  ['PATCH', `/platform/licenses/${lic.id}`, { extendDays: 30 }],
  ['POST', `/platform/licenses/${lic.id}/revoke`, {}],
  ['GET', '/platform/limits'],
  ['GET', `/platform/businesses/${shopB.id}/limits`],
  ['PATCH', `/platform/businesses/${shopB.id}/limits`, { limits: { stockItems: null } }],
  ['GET', '/platform/plans'],
  ['POST', '/platform/plans', { key: `yetkisiz-${Date.now() % 1000000}`, name: 'Yetkisiz', maxStockItems: null }],
  ['GET', '/platform/license'],
  ['PUT', '/platform/license', { key: '' }],
];
const principals = [
  ['isletmeYoneticisi', sess.isletmeYoneticisi, shopA.id],
  ['isletmeYoneticisi', sess.isletmeYoneticisi, shopB.id], // başka işletmenin kimliğiyle başlık
  ['calisan', sess.calisan, shopA.id],
  ['digerIsletmeYoneticisi', sess.digerIsletmeYoneticisi, shopB.id],
  ['digerIsletmeYoneticisi', sess.digerIsletmeYoneticisi, shopA.id],
  ['musteriHesabi', sess.musteriHesabi, null],
  ['oturumsuz', null, null],
  ['oturumsuz', null, shopA.id],
  ['iptalEdilmisOturum', sess.iptalEdilmisOturum, null],
];
console.log('\n[1] Rol × uç matrisi (yalnız sahip 2xx; diğerleri 401/403)');
const table = {};
for (const [m, p, b] of endpoints) {
  const key = `${m} ${p.split('?')[0].replace(/[0-9a-f-]{36}/g, ':id')}`;
  const row = (table[key] = {});
  for (const [name, token, shopHdr] of principals) {
    const r = await call(token, m, p, b, shopHdr ? { 'x-shop-id': shopHdr } : {});
    const label = shopHdr ? `${name}+X-Shop-Id` : name;
    row[label] = r.status;
    ok(r.status === 401 || r.status === 403, `${name}${shopHdr ? ' (X-Shop-Id)' : ''} ${m} ${p} → 401/403 olmalı`, `(${r.status})`);
  }
  if (!(m === 'POST' && p.endsWith('/revoke')) && !(m === 'PUT')) {
    const r = await owner(m, p, b);
    row.sahip = r.status;
    if (m === 'POST' && p === '/platform/plans' && r.body?.id) await owner('DELETE', `/platform/plans/${r.body.id}`);
    if (m === 'POST' && p === '/platform/licenses/installation' && r.body?.license?.id) await owner('POST', `/platform/licenses/${r.body.license.id}/revoke`, { reason: 'betik temizliği' });
    ok(r.status >= 200 && r.status < 300, `sahip ${m} ${p} → 2xx olmalı`, `(${r.status} ${JSON.stringify(r.body).slice(0, 120)})`);
  }
}
const labels = [...new Set(Object.values(table).flatMap((r) => Object.keys(r)))];
const summary = {};
for (const l of labels) summary[l] = [...new Set(Object.values(table).map((r) => r[l]).filter((x) => x !== undefined))].sort().join('/');
console.log('  özet (rol → görülen durum kodları):', JSON.stringify(summary));

// ── 2) İşletme tarafından limit/lisans yazma denemeleri etkisiz ──
console.log('\n[2] İşletme tarafı limit/lisans alanı yazma denemeleri');
const before = JSON.stringify((await owner('GET', `/platform/businesses/${shopB.id}/limits`)).body.limits);
const subBefore = (await owner('GET', `/shops`)).body.find((s) => s.id === shopB.id)?.subscriptionUntil;
const evil = {
  limits: { stockItems: null, pendingQuotes: null, customers: null }, maxStockItems: null, maxCustomers: null, maxPendingQuotes: null,
  plan: 'standard', subscriptionUntil: '2099-01-01', features: { corel: true },
};
const tries = [
  ['PATCH', '/business-profile', evil],
  ['PUT', '/business-profile', evil],
  ['PATCH', `/shops/${shopB.id}`, evil],
  ['PATCH', `/platform/businesses/${shopB.id}`, evil],
  ['PATCH', `/platform/businesses/${shopB.id}/limits`, evil],
  ['POST', `/shops/${shopB.id}/branches`, { name: 'Şube', ...evil }],
];
for (const [m, p, b] of tries) {
  const r = await call(sess.digerIsletmeYoneticisi, m, p, b, { 'x-shop-id': shopB.id });
  console.log(`  ${m} ${p} → ${r.status}`);
  ok(![200, 201].includes(r.status) || p.includes('business-profile') || p.includes('branches'), `${m} ${p} işletme yöneticisine açık olmamalı`, `(${r.status})`);
}
const after = JSON.stringify((await owner('GET', `/platform/businesses/${shopB.id}/limits`)).body.limits);
const subAfter = (await owner('GET', `/shops`)).body.find((s) => s.id === shopB.id)?.subscriptionUntil;
ok(before === after, 'işletme yöneticisinin gönderdiği limit alanları limitleri DEĞİŞTİRMEDİ', `(${before} → ${after})`);
ok(subBefore === subAfter, 'abonelik bitişi DEĞİŞMEDİ', `(${subBefore} → ${subAfter})`);

// ── 3) Limit uygulama ──
console.log('\n[3] Limit uygulama (Dükkân B: lisansla stok +5, bekleyen teklif +1, cari +3 hak)');
const adminB = (m, p, b) => call(sess.digerIsletmeYoneticisi, m, p, b, { 'x-shop-id': shopB.id });
const usageOf = async () => (await owner('GET', `/platform/businesses/${shopB.id}/limits`)).body.usage;
const cust = async (i) => adminB('POST', '/customers', { name: `Limit Cari ${Date.now()}-${i}` });
const u0 = await usageOf();
const cur = (await owner('GET', `/platform/licenses?shopId=${shopB.id}&status=active`)).body[0];
// Eşzamanlılık denemesi için cari limitini önce tam dolu (kullanım + 0) yap.
const lic1 = (await owner('PATCH', `/platform/licenses/${cur.id}`, { limits: { customers: u0.customers + 3, stockItems: u0.stockItems + 5, pendingQuotes: u0.pendingQuotes + 1 } })).body;
for (let i = 0; i < 3; i++) await cust(i);
const over = await cust(99);
ok(over.status === 409 && JSON.stringify(over.raw).includes('CUSTOMER_LIMIT'), 'cari limiti dolunca 409 CUSTOMER_LIMIT', `(${over.status} ${JSON.stringify(over.raw).slice(0, 200)})`);
// Eşzamanlılık: 1 hak aç → 6 paralel istekten TAM 1'i geçmeli.
const cur2 = (await owner('PATCH', `/platform/licenses/${lic1.id}`, { limits: { customers: u0.customers + 4 } })).body;
const par = await Promise.all(Array.from({ length: 6 }, (_, i) => cust(200 + i)));
ok(par.filter((r) => r.status < 300).length === 1, 'eşzamanlı 6 istekte yalnız 1 cari eklendi', `(${par.map((r) => r.status)})`);
ok(par.filter((r) => r.status === 409).length === 5, 'diğer 5 istek 409');
const u1 = await usageOf();
ok(u1.customers === u0.customers + 4, 'cari sayısı limiti aşmadı', `(${u1.customers} / ${u0.customers + 4})`);

// Bekleyen teklif (+1 hak)
const someCustomer = (await adminB('GET', '/customers?limit=1')).body;
const buyer = (someCustomer.items ?? someCustomer.data ?? someCustomer)[0]?.id;
const quoteBody = { buyerCustomerId: buyer, items: [{ lineKind: 'processing', itemName: 'Limit denemesi', quantity: 1, unitPrice: 0, billingUnit: 'piece' }] };
const q1 = await adminB('POST', '/quotes', quoteBody);
const q2 = await adminB('POST', '/quotes', quoteBody);
ok(q1.status < 300, 'son bekleyen teklif hakkıyla teklif açıldı', `(${q1.status} ${JSON.stringify(q1.raw).slice(0, 160)})`);
ok(q2.status === 409 && JSON.stringify(q2.raw).includes('QUOTE_LIMIT'), 'sonraki bekleyen teklif 409 QUOTE_LIMIT', `(${q2.status} ${JSON.stringify(q2.raw).slice(0, 160)})`);
// Teklif reddedilince (bekleyen sayılmaz) yer açılır.
if (q1.body?.id) {
  await adminB('PATCH', `/quotes/${q1.body.id}/status`, { status: 'rejected' });
  const uq = await usageOf();
  console.log(`  (teklif durumu değiştirme sonrası bekleyen teklif: ${uq.pendingQuotes})`);
}

// Stok (+5 hak): toplu giriş sınırı aşarsa hiçbir şey yazılmaz; sınır içinde geçer.
const item = (i) => ({ categoryName: 'Limit Deneme', templateName: 'Limit Levha', brandName: 'LM', colorName: `Renk${Date.now() % 100000}-${i}`, thicknessMm: 3, sheetWidthMm: 1000, sheetHeightMm: 2000 });
const s0 = (await usageOf()).stockItems;
const bigBatch = await adminB('POST', '/plates/batch', { items: Array.from({ length: 6 }, (_, i) => ({ ...item(i), copies: 1 })) });
ok(bigBatch.status === 409 && JSON.stringify(bigBatch.raw).includes('STOCK_LIMIT'), '6 kalemlik toplu giriş (5 hak) 409 STOCK_LIMIT', `(${bigBatch.status} ${JSON.stringify(bigBatch.raw).slice(0, 200)})`);
ok((await usageOf()).stockItems === s0, 'reddedilen toplu girişten hiçbir stok yazılmadı');
const smallBatch = await adminB('POST', '/plates/batch', { items: Array.from({ length: 5 }, (_, i) => item(i)) });
ok(smallBatch.status < 300, '5 kalemlik toplu giriş geçti', `(${smallBatch.status} ${JSON.stringify(smallBatch.raw).slice(0, 200)})`);
const one = await adminB('POST', '/plates/batch', { items: [item(9)] });
ok(one.status === 409 && JSON.stringify(one.raw).includes('STOCK_LIMIT'), 'dolu stokta yeni kalem 409 STOCK_LIMIT', `(${one.status})`);
const list = await adminB('GET', '/plates?limit=5');
ok(list.status === 200, 'mevcut stok okunabiliyor (kilitlenmedi)', `(${list.status})`);
const ownerBatch = await call(T, 'POST', '/plates/batch', { items: [item(10)] }, { 'x-shop-id': shopB.id });
ok(ownerBatch.status < 300, 'sistem sahibi limitten muaf (stok eklendi)', `(${ownerBatch.status})`);

// Uzat + iptal akışı
const ext = await owner('PATCH', `/platform/licenses/${cur2.id}`, { extendDays: 30 });
ok(ext.status < 300 && ext.body?.version === cur2.version + 1, 'süre uzatma yeni sürüm açtı', `(${ext.status} v${ext.body?.version})`);
const hist = (await owner('GET', `/platform/licenses/${ext.body.id}`)).body.history;
ok(hist.filter((h) => h.status === 'superseded').length === ext.body.version - 1 && hist.filter((h) => h.status === 'active').length === 1, 'eski sürümler iptal (superseded), tek etkin sürüm');
const stale = await owner('PATCH', `/platform/licenses/${cur2.id}`, { extendDays: 1 });
ok(stale.status === 409, 'eski sürüm düzenlenemez (409)', `(${stale.status})`);
const rev = await owner('POST', `/platform/licenses/${ext.body.id}/revoke`, { reason: 'betik' });
ok(rev.status < 300 && rev.body?.license?.status === 'revoked', 'lisans iptal edildi');
const instl = await owner('POST', '/platform/licenses/installation', { licensee: 'Betik Firma', maxBusinesses: 3, expiresAt: day(30), features: ['corel'] });
ok(instl.status < 300 && instl.body?.license?.key?.startsWith('STL1.'), 'kurulum lisansı panelden üretildi', `(${instl.status})`);
if (instl.body?.license?.id) await owner('POST', `/platform/licenses/${instl.body.license.id}/revoke`, { reason: 'betik' });

console.log(`\n${checks} denetim, ${failures} hata.`);
process.exit(failures ? 1 : 0);
