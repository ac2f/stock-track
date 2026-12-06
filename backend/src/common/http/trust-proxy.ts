import { BlockList, isIP } from 'net';

/**
 * Hangi `X-Forwarded-For` girdisine inanılır (hız sınırlarının ve kayıtların istemci IP'si)?
 *
 * Express'in düz adım sayısı (`trust proxy = 1`) isteği kim gönderirse göndersin son girdiye inanır. API portu (3000)
 * yerel ağa da açık olduğundan, ona doğrudan bağlanan biri başlığa istediği adresi yazıp her istekte yeni bir hız
 * sınırı sayacı alabiliyordu (sınırsız parola denemesi). Burada bir girdiye yalnız, geldiği adres vekillerden biriyse
 * (`TRUST_PROXY_FROM`: öntanımlı olarak nginx'in Docker ağı ve bu makine) ve en çok `TRUST_PROXY_HOPS` adım için inanılır.
 */
export const DEFAULT_TRUST_PROXY_FROM = 'loopback,172.16.0.0/12';

const NAMED: Record<string, string[]> = {
  loopback: ['127.0.0.0/8', '::1/128'],
  linklocal: ['169.254.0.0/16', 'fe80::/10'],
  uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'],
};

/** `::ffff:172.18.0.3` → `172.18.0.3` (çift yığınlı sokette IPv4 eşi bu biçimde gelir). */
function plain(addr: string): string {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  return m ? m[1] : addr;
}

/** Vekiller: adres / alt ağ listesi (`loopback`, `10.0.0.0/8`, `192.168.1.5`); geçersiz girdi hata verir. */
export function proxyList(spec: string): BlockList {
  const list = new BlockList();
  for (const raw of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    for (const entry of NAMED[raw.toLowerCase()] ?? [raw]) {
      const [addr, bits] = entry.split('/');
      const type = isIP(addr);
      if (!type) throw new Error(`TRUST_PROXY_FROM: "${raw}" bir adres ya da alt ağ değil.`);
      const family = type === 4 ? 'ipv4' : 'ipv6';
      if (bits === undefined) list.addAddress(addr, family);
      else {
        const prefix = Number(bits);
        if (!/^\d+$/.test(bits) || prefix > (type === 4 ? 32 : 128)) {
          throw new Error(`TRUST_PROXY_FROM: "${raw}" alt ağ uzunluğu geçersiz.`);
        }
        list.addSubnet(addr, prefix, family);
      }
    }
  }
  return list;
}

/** Express'in `trust proxy` işlevi: sağdan i. adım, bir vekilden geliyorsa ve i < hops ise inanılır. */
export function trustProxy(hops: number, spec: string): (addr: string, i: number) => boolean {
  if (hops <= 0) return () => false;
  const list = proxyList(spec);
  return (addr: string, i: number) => {
    if (i >= hops) return false;
    const a = plain(addr);
    const type = isIP(a);
    return type !== 0 && list.check(a, type === 4 ? 'ipv4' : 'ipv6');
  };
}
