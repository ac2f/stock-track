import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '../lib/toast';

interface DetectedCode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(src: CanvasImageSource): Promise<DetectedCode[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function detectorCtor(): BarcodeDetectorCtor | null {
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
  return w.BarcodeDetector ?? null;
}

/**
 * Okunan değer bu uygulamanın adresiyse içindeki yolu döndürür (aynı sekmede
 * açılır); değilse null.
 */
export function inAppPath(raw: string, origin = window.location.origin): string | null {
  try {
    const u = new URL(raw, origin);
    if (u.origin !== origin) return null;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}

/** Kamerayla etiket/iş föyü QR'ını okutur; uygulama içi bağlantıyı açar. */
export function QrScanButton({ className = 'btn-secondary btn-sm' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} title="Etiket ya da iş föyündeki QR'ı okut">
        📷 QR okut
      </button>
      {open && <ScanDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ScanDialog({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const navigate = useNavigate();
  const Ctor = detectorCtor();
  const [error, setError] = useState<string | null>(
    Ctor ? null : 'Bu tarayıcı QR okutmayı desteklemiyor. Telefonun kamera uygulamasıyla okutabilirsiniz.',
  );

  useEffect(() => {
    if (!Ctor) return;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    const detector = new Ctor({ formats: ['qr_code'] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) return;
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(v);
            const raw = codes[0]?.rawValue;
            if (raw) {
              const path = inAppPath(raw);
              onClose();
              if (path) navigate(path);
              else toast.info(`Okunan: ${raw}`);
              return;
            }
          } catch {
            /* kare hazır değil: sonraki kare */
          }
          timer = window.setTimeout(tick, 300);
        };
        tick();
      } catch {
        setError('Kameraya erişilemedi. Tarayıcı izinlerini kontrol edin.');
      }
    })();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [Ctor, navigate, onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="QR okut">
      <div className="card w-full max-w-sm space-y-3 p-4">
        <p className="font-semibold">QR okut</p>
        {error ? (
          <p className="text-sm text-slate-600">{error}</p>
        ) : (
          <video ref={videoRef} className="aspect-square w-full rounded-lg bg-black object-cover" muted playsInline />
        )}
        <div className="flex justify-end">
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
