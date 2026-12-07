#!/usr/bin/env node
// Tarayıcı DUMAN testi (Playwright): sistem sahibi, işletme yöneticisi, çalışan ve müşteri olarak giriş yapıp ekranları gezer.
//
//   ST_API=http://localhost:4112 node scripts/e2e-ui.mjs        (ya da: npm run test:ui --prefix backend)
//
// Ön koşul: çalışan sunucu (ST_API) ve `playwright` (global/önceden kurulu; NODE_PATH ile bulunur). Ön yüz derlemesi yoksa
// `vite build` çalıştırılır, sonra `vite preview` (ST_UI_PORT, öntanımlı 5180) bu betik tarafından başlatılıp kapatılır.
// Her ekranda yakalanır: konsol hatası, yakalanmamış istisna, 4xx/5xx ağ yanıtı (beklenenler hariç), başarısız istek,
// boş/çökük ekran (ErrorBoundary ya da boş gövde). Ekran görüntüleri (mobil 390 px + masaüstü) ST_SHOTS dizinine
// (öntanımlı: işletim sistemi geçici dizini/st-ui-shots) yazılır; repoya KONMAZ. Hata varsa çıkış kodu 1.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('playwright bulunamadı (NODE_PATH ya da global kurulum gerekir).');
  process.exit(2);
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.ST_API || 'http://localhost:4112';
const PORT = process.env.ST_UI_PORT || '5180';
const UI = `http://localhost:${PORT}`;
const SHOTS = process.env.ST_SHOTS || path.join(os.tmpdir(), 'st-ui-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PW = 'Yalitim1234!x';
const OWNER = { email: process.env.ST_OWNER_EMAIL || 'owner@stocktrack.local', password: process.env.ST_OWNER_PASSWORD || 'Owner123!' };
const USERS = {
  yonetici: { email: 'ui-admin@test.local', name: 'UI Yönetici' },
  calisan: { email: 'ui-calisan@test.local', name: 'UI Çalışan' },
  musteri: { email: 'ui-musteri@test.local' },
};

async function api(method, p, body, token, headers = {}) {
  const r = await fetch(`${API}/api/v1${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j = null;
  try {
    j = await r.json();
  } catch {
    /* gövde yok */
  }
  return { status: r.status, body: j && j.data !== undefined && j.success !== false ? j.data : j, raw: j };
}
// Cihaz sınırına takılmamak için önce o hesabın eski oturumlarını kapatır (giriş + çıkış).
async function resetSessions(email, password) {
  let r = await api('POST', '/auth/login', { email, password });
  if (r.status === 409) r = await api('POST', '/auth/login', { email, password, revokeOwnOthers: true });
  if (r.body?.accessToken) {
    await api('POST', '/auth/logout', { refreshToken: r.body.refreshToken }, r.body.accessToken);
    return r.body;
  }
  return null;
}

// ── Hazırlık ──
const ownerSess = await resetSessions(OWNER.email, OWNER.password);
if (!ownerSess) {
  console.error('Sistem sahibi girişi başarısız (ST_API / ST_OWNER_* kontrol edin).');
  process.exit(2);
}
const ot = (await api('POST', '/auth/login', OWNER)).body.accessToken;
const shops = (await api('GET', '/shops', undefined, ot)).body ?? [];
let shop = shops.find((s) => s.name === 'UI Testi İşletmesi');
if (!shop) shop = (await api('POST', '/shops', { name: 'UI Testi İşletmesi' }, ot)).body;
const AREAS = ['sales', 'stock', 'quotes', 'banking', 'catalog', 'reports', 'expenses', 'payments', 'settings', 'customers', 'purchases', 'processing'];
const full = Object.fromEntries(AREAS.map((a) => [a, { read: true, write: true }]));
for (const [k, isAdmin] of [['yonetici', true], ['calisan', false]]) {
  if (!(await resetSessions(USERS[k].email, PW)))
    await api('POST', `/shops/${shop.id}/members`, { newUser: { fullName: USERS[k].name, email: USERS[k].email, password: PW }, isAdmin, permissions: full }, ot);
}
if (!(await resetSessions(USERS.musteri.email, PW))) {
  await api('POST', '/customer-registration', { email: USERS.musteri.email, password: PW, acceptKvkk: true, accountType: 'individual', fullName: 'UI Müşteri', phone: '05320000066', province: 'İstanbul', district: 'Kadıköy' });
  await resetSessions(USERS.musteri.email, PW);
}
// Yönetici sahnesi: biraz veri (boş ekran yerine dolu ekranlar gezilsin).
const adm = (await api('POST', '/auth/login', { email: USERS.yonetici.email, password: PW })).body;
const hs = { 'x-shop-id': shop.id };
if (adm?.accessToken) {
  const t = adm.accessToken;
  const c = (await api('POST', '/customers', { name: 'UI Müşterisi ' + Date.now().toString(36) }, t, hs)).body;
  await api('POST', '/suppliers', { name: 'UI Tedarikçi ' + Date.now().toString(36) }, t, hs);
  const tpl = (await api('POST', '/plates/ensure-template', { categoryName: 'Pleksi', measurementType: 'area', brandName: 'UI', colorName: 'Beyaz', thicknessMm: 3, sheetWidthMm: 1220, sheetHeightMm: 2440 }, t, hs)).body;
  if (tpl?.template?.id) await api('POST', '/plates', { templateId: tpl.template.id, widthMm: 1220, heightMm: 2440, quantityInStock: 3 }, t, hs);
  if (c?.id) await api('POST', '/quotes', { buyerCustomerId: c.id, items: [{ lineKind: 'service', itemName: 'Montaj', quantity: 1, unitPrice: 100 }] }, t, hs);
  // Vitrin: işletme profili herkese açık + öne çıkan kart (yeniden çalıştırmada hak dolu olabilir; hata yok sayılır).
  await api('PATCH', '/showcase/profile', { isPublic: true, slug: 'ui-testi', intro: 'Arayüz duman testi işletmesi.', reviewsEnabled: true }, t, hs);
  await api('POST', '/showcase/featured', { kind: 'card', title: 'Duman testi kampanyası', body: 'Örnek öne çıkarma.' }, t, hs);
  await api('POST', '/auth/logout', { refreshToken: adm.refreshToken }, t);
}
// Müşteri hesabından yorum (hesap 24 saatten yeniyse sunucu reddeder; duman testi için önemsiz).
{
  const m = (await api('POST', '/auth/login', { email: USERS.musteri.email, password: PW })).body;
  if (m?.accessToken) {
    await api('PUT', '/customer-reviews/shops/ui-testi', { rating: 5, body: 'Duman testi yorumu, işçilik güzeldi.' }, m.accessToken);
    await api('POST', '/auth/logout', { refreshToken: m.refreshToken }, m.accessToken);
  }
}

// ── Ön yüz ──
let previewProc = null;
const fe = path.join(ROOT, 'frontend');
async function up(url) {
  try {
    return (await fetch(url)).status < 500;
  } catch {
    return false;
  }
}
if (!(await up(UI))) {
  if (!fs.existsSync(path.join(fe, 'dist', 'index.html')) || process.env.ST_UI_BUILD) {
    console.log('ön yüz derleniyor...');
    execSync('npx vite build', { cwd: fe, stdio: 'ignore' });
  }
  previewProc = spawn('npx', ['vite', 'preview', '--port', PORT, '--strictPort'], { cwd: fe, env: { ...process.env, PREVIEW_API: API }, stdio: 'ignore' });
  for (let i = 0; i < 40 && !(await up(UI)); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await up(UI))) {
    console.error('vite preview açılmadı.');
    previewProc.kill();
    process.exit(2);
  }
}

const SHOP_ROUTES = ['/', '/plates', '/catalog', '/price-rules', '/services', '/purchases', '/shop-transfers', '/directory', '/customer-requests', '/business', '/help', '/stock-tools', '/setup', '/queue', '/field-board', '/schedule', '/quotes', '/customers', '/payments', '/cheques', '/bank-reconciliation', '/team', '/devices', '/security', '/audit', '/privacy', '/expenses', '/reports', '/settings', '/sync', '/business?tab=showcase', '/vitrin', '/i/ui-testi'];
// Beklenen (hata sayılmayan) yanıtlar: [rol, url deseni, durumlar].
const EXPECTED = [
  [/.*/, /\/auth\/refresh$/, [401]],
  [/calisan/, /.*/, [403]], // çalışanın yetkisi olmayan ekranları 403 alması doğru
  [/musteri/, /.*/, [403]],
  [/.*/, /\/sync\/|\/corel\//, [401, 403, 404]], // yerel sunucu/Corel uçları bu kurulumda yok
];
const isExpected = (role, url, status) => EXPECTED.some(([r, u, s]) => r.test(role) && u.test(url) && s.includes(status));

const issues = [];
const browser = await chromium.launch();
async function session(role, creds, viewport, tag) {
  const ctx = await browser.newContext({ viewport, locale: 'tr-TR' });
  const page = await ctx.newPage();
  let where = 'giriş';
  const add = (kind, msg) => issues.push(`[${role}/${tag}] ${where}: ${kind} ${msg}`.slice(0, 300));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Ağ yanıtı hataları ayrıca (response) olarak izlenir; tarayıcının genel "Failed to load resource" satırı yineleme olur.
    if (/Failed to load resource/.test(t)) return;
    add('konsol', t);
  });
  page.on('pageerror', (e) => add('istisna', e.message));
  page.on('requestfailed', (r) => {
    if (!/net::ERR_ABORTED/.test(r.failure()?.errorText ?? '')) add('istek-başarısız', `${r.method()} ${r.url()} ${r.failure()?.errorText}`);
  });
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 && /\/api\//.test(u) && !isExpected(role, u, r.status())) add(`HTTP ${r.status()}`, `${r.request().method()} ${u.replace(UI, '')}`);
  });
  const settle = async () => {
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(250);
  };
  async function check(label) {
    where = label;
    await settle();
    const bad = await page.evaluate(() => {
      const t = document.body?.innerText ?? '';
      if (/Bu ekranda bir sorun çıktı/.test(t)) return 'ErrorBoundary: ' + t.slice(0, 160).replace(/\s+/g, ' ');
      if (t.trim().length < 15) return 'boş ekran';
      return '';
    });
    if (bad) add('EKRAN', bad);
  }
  async function shot(name) {
    await page.screenshot({ path: path.join(SHOTS, `${role}-${tag}-${name}.png`) }).catch(() => {});
  }
  // Giriş (gerçek form).
  await page.goto(UI + '/login');
  await page.fill('#login-email', creds.email);
  await page.fill('#login-password', creds.password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).catch(() => add('GİRİŞ', 'giriş sonrası yönlenmedi')), page.click('button[type=submit]')]);
  await check('giriş sonrası');
  await shot('giris');
  // Giriş sonrası kapılar (yasal metin onayı vb.)
  for (const re of [/Kabul ediyorum/i, /Onayla/i, /Devam/i]) {
    const b = page.getByRole('button', { name: re }).first();
    if (await b.isVisible().catch(() => false)) {
      const cb = page.locator('input[type=checkbox]');
      for (let i = 0; i < (await cb.count()); i++) await cb.nth(i).check().catch(() => {});
      await b.click().catch(() => {});
      await settle();
      break;
    }
  }
  return { page, ctx, check, shot, setWhere: (w) => (where = w) };
}
async function walk(s, routes, role, tag) {
  for (const route of routes) {
    await s.page.goto(UI + route).catch((e) => issues.push(`[${role}/${tag}] ${route}: gezinme ${e.message}`.slice(0, 200)));
    await s.check(route);
    await s.shot(route.replace(/\W+/g, '_') || 'ana');
    // Ekrandaki sekmeler (role=tab) ya da alt menü düğmeleri sırayla açılır.
    const tabs = s.page.locator('[role=tab]');
    const n = await tabs.count();
    for (let i = 0; i < Math.min(n, 14); i++) {
      const name = ((await tabs.nth(i).innerText().catch(() => '')) || `sekme${i}`).trim().replace(/\s+/g, ' ');
      await tabs.nth(i).click({ timeout: 3000 }).catch(() => {});
      await s.check(`${route} › ${name}`);
      if (tag === 'masaustu') await s.shot(`${route.replace(/\W+/g, '_') || 'ana'}-${i}`);
    }
  }
}

const DESK = { width: 1366, height: 850 };
const MOB = { width: 390, height: 844 };
for (const [tag, vp] of [['masaustu', DESK], ['mobil', MOB]]) {
  // Sistem sahibi: platform ekranları + işletme ekranları
  let s = await session('sahip', OWNER, vp, tag);
  await walk(s, ['/platform', '/security', '/help', '/audit', '/team', '/'], 'sahip', tag);
  await s.ctx.close();
  await resetSessions(OWNER.email, OWNER.password);

  s = await session('yonetici', { email: USERS.yonetici.email, password: PW }, vp, tag);
  await walk(s, SHOP_ROUTES, 'yonetici', tag);
  await s.ctx.close();
  await resetSessions(USERS.yonetici.email, PW);

  s = await session('calisan', { email: USERS.calisan.email, password: PW }, vp, tag);
  await walk(s, ['/', '/plates', '/quotes', '/customers', '/schedule', '/queue', '/stock-tools', '/help', '/devices', '/security'], 'calisan', tag);
  await s.ctx.close();
  await resetSessions(USERS.calisan.email, PW);

  s = await session('musteri', { email: USERS.musteri.email, password: PW }, vp, tag);
  await walk(s, ['/vitrin', '/i/ui-testi', '/'], 'musteri', tag);
  // Müşteri paneli: alt menüdeki sekme düğmeleri.
  const nav = s.page.locator('nav[aria-label="Müşteri paneli"] button, nav[aria-label="Müşteri paneli"] a');
  const nn = await nav.count();
  for (let i = 0; i < nn; i++) {
    const name = ((await nav.nth(i).innerText().catch(() => '')) || `sekme${i}`).trim().replace(/\s+/g, ' ');
    await nav.nth(i).click({ timeout: 3000 }).catch(() => {});
    await s.check(`müşteri paneli › ${name}`);
    await s.shot(`panel-${i}`);
  }
  if (!nn) issues.push(`[musteri/${tag}] müşteri paneli alt menüsü bulunamadı`);
  await s.ctx.close();
  await resetSessions(USERS.musteri.email, PW);
}
// Oturumsuz ziyaretçi: vitrin liste ve profil sayfaları (giriş yok).
for (const [tag, vp] of [['masaustu', DESK], ['mobil', MOB]]) {
  const ctx = await browser.newContext({ viewport: vp, locale: 'tr-TR' });
  const page = await ctx.newPage();
  let where = 'açılış';
  const add = (kind, msg) => issues.push(`[ziyaretci/${tag}] ${where}: ${kind} ${msg}`.slice(0, 300));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && add('konsol', m.text()));
  page.on('pageerror', (e) => add('istisna', e.message));
  page.on('response', (r) => r.status() >= 400 && /\/api\//.test(r.url()) && !/\/auth\/refresh$/.test(r.url()) && add(`HTTP ${r.status()}`, r.url().replace(UI, '')));
  for (const route of ['/vitrin', '/vitrin?sort=rating', '/i/ui-testi']) {
    where = route;
    await page.goto(UI + route).catch((e) => add('gezinme', e.message));
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const body = await page.evaluate(() => document.body?.innerText ?? '');
    if (/Bu ekranda bir sorun çıktı/.test(body) || body.trim().length < 15) add('EKRAN', body.slice(0, 120));
    if (route === '/i/ui-testi' && !/UI Testi İşletmesi/.test(body)) add('EKRAN', 'profil sayfasında işletme adı yok');
    await page.screenshot({ path: path.join(SHOTS, `ziyaretci-${tag}-${route.replace(/\W+/g, '_')}.png`) }).catch(() => {});
  }
  await ctx.close();
}
await browser.close();
if (previewProc) previewProc.kill();

const uniq = [...new Set(issues)];
console.log(`ekran görüntüleri: ${SHOTS}`);
if (uniq.length) {
  console.log(`\n${uniq.length} sorun:`);
  for (const i of uniq) console.log('  ' + i);
  process.exit(1);
}
console.log('arayüz duman testi temiz.');
