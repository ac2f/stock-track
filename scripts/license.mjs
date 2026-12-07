#!/usr/bin/env node
// Kurulum lisansı aracı (lisans veren kullanır; ÖZEL ANAHTAR sunucuya/repoya girmez). Yeni bağımlılık yok.
//
//   node scripts/license.mjs keygen [--out license-keys]
//       Ed25519 anahtar çifti üretir: <out>/license-private.pem (GİZLİ, .gitignore'da) ve license-public.pem.
//   node scripts/license.mjs sign --key license-keys/license-private.pem --licensee "Firma A.Ş." \
//        [--max-businesses 5] [--expires 2027-12-31] [--features corel,network,directory,trade] [--id L-0001]
//       İmzalı lisans anahtarını (STL1....) ekrana yazar. --max-businesses / --expires / --features verilmezse sınırsız.
//   node scripts/license.mjs verify --public license-keys/license-public.pem "<STL1...>"
//       Anahtarı doğrular ve içeriğini gösterir.
//
// Biçim: STL1.<base64url(JSON)>.<base64url(Ed25519 imza)> (backend/src/modules/licensing/license-codec.ts).
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FEATURES = ['corel', 'network', 'directory', 'trade', 'customerRequests', 'advancedFinance'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function args(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[++i];
    else rest.push(argv[i]);
  }
  return { flags, rest };
}
const die = (m) => {
  console.error(`Hata: ${m}`);
  process.exit(1);
};
const b64u = (b) => Buffer.from(b).toString('base64url');

const [cmd, ...tail] = process.argv.slice(2);
const { flags, rest } = args(tail);

if (cmd === 'keygen') {
  const dir = flags.out ?? 'license-keys';
  const priv = join(dir, 'license-private.pem');
  if (existsSync(priv)) die(`${priv} zaten var; üzerine yazılmaz (eski anahtarla verilmiş lisanslar geçersiz kalırdı).`);
  mkdirSync(dir, { recursive: true });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  writeFileSync(join(dir, 'license-public.pem'), pub);
  console.log(`Özel anahtar : ${priv}  (GİZLİ tutun; repoya girmez)`);
  console.log(`Açık anahtar : ${join(dir, 'license-public.pem')}`);
  console.log('\nAçık anahtarı backend/src/modules/licensing/license-public-key.ts dosyasındaki listeye yapıştırın ya da');
  console.log('LICENSE_PUBLIC_KEY ortam değişkenine verin:\n');
  console.log(pub);
} else if (cmd === 'sign') {
  if (!flags.key) die('--key <özel anahtar .pem> gerekli.');
  if (!flags.licensee?.trim()) die('--licensee "Firma adı" gerekli.');
  const max = flags['max-businesses'] === undefined ? null : Number(flags['max-businesses']);
  if (max !== null && !(Number.isInteger(max) && max >= 1)) die('--max-businesses 1 ya da daha büyük tam sayı olmalı.');
  const expiresAt = flags.expires ?? null;
  if (expiresAt !== null && !DATE.test(expiresAt)) die('--expires YYYY-AA-GG biçiminde olmalı.');
  let features = null;
  if (flags.features !== undefined) {
    features = flags.features.split(',').map((f) => f.trim()).filter(Boolean);
    const bad = features.filter((f) => !FEATURES.includes(f));
    if (bad.length) die(`Bilinmeyen özellik: ${bad.join(', ')} (geçerli: ${FEATURES.join(', ')})`);
  }
  const payload = {
    v: 1,
    id: flags.id ?? `L-${randomBytes(4).toString('hex')}`,
    licensee: flags.licensee.trim(),
    maxBusinesses: max,
    expiresAt,
    features,
    issuedAt: new Date().toISOString().slice(0, 10),
  };
  const body = `STL1.${b64u(Buffer.from(JSON.stringify(payload), 'utf8'))}`;
  const sig = sign(null, Buffer.from(body, 'utf8'), createPrivateKey(readFileSync(flags.key)));
  console.log(`${body}.${b64u(sig)}`);
  console.error(`\nLisans: ${payload.id} · ${payload.licensee} · işletme ${max ?? '∞'} · bitiş ${expiresAt ?? 'süresiz'} · özellikler ${features?.join(',') ?? 'hepsi'}`);
} else if (cmd === 'verify') {
  if (!flags.public) die('--public <açık anahtar .pem> gerekli.');
  const token = (rest[0] ?? '').replace(/\s+/g, '');
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'STL1') die('Biçim tanınmadı.');
  const ok = verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey(readFileSync(flags.public)), Buffer.from(parts[2], 'base64url'));
  if (!ok) die('İMZA GEÇERSİZ.');
  console.log('İmza geçerli.');
  console.log(JSON.stringify(JSON.parse(Buffer.from(parts[1], 'base64url').toString()), null, 2));
} else {
  console.log('Kullanım: node scripts/license.mjs keygen | sign | verify  (ayrıntı: dosyanın başındaki açıklama)');
  process.exit(cmd ? 1 : 0);
}
