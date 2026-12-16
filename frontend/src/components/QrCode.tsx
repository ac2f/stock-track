import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Uygulama içi adresi tam bağlantıya çevirir (QR telefondan açılabilsin). */
export function appUrl(path: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Metni QR görseline çevirir (çevrimdışı; harici servis yok). */
export function QrCode({ value, size = 112, className = '' }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M' })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(''));
    return () => {
      alive = false;
    };
  }, [value, size]);
  return src ? (
    <img src={src} width={size} height={size} alt="QR kod" className={`bg-white ${className}`} />
  ) : (
    <span style={{ width: size, height: size }} className={`inline-block bg-slate-100 ${className}`} aria-hidden />
  );
}
