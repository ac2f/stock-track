import { useQuery } from '@tanstack/react-query';
import { fetchUsage, USAGE_KIND_KEY, usageNoticeState, usageText, type UsageKind } from '../api/licensing.api';
import { useAuth } from '../context/AuthContext';
import { getActiveShopId } from '../lib/shop';

const TEXT: Record<UsageKind, { what: string; fix: string }> = {
  stock: {
    what: 'stok kalemi',
    fix: 'Kullanmadığınız kalemleri silin ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin.',
  },
  quote: {
    what: 'bekleyen teklif',
    fix: 'Bekleyen tekliflerden birini kabul/ret/iptal edin ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin.',
  },
  customer: {
    what: 'cari müşteri',
    fix: 'Kullanmadığınız carileri silin (hareketi olanın kişisel bilgileri silinir, tutarları kalır) ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin.',
  },
};

/**
 * Ekleme ekranlarında kalan hakkı gösterir; limit dolunca (yalnız YENİ ekleme engellenir, var olan kayıtlar
 * etkilenmez) nedenini ve çözümü açıklar. Sistem sahibi muaftır; bilgi alınamazsa hiçbir şey göstermez.
 */
export function UsageLimitNotice({ kind }: { kind: UsageKind }) {
  const shopId = getActiveShopId();
  const { hasRole } = useAuth();
  const { data } = useQuery({ queryKey: ['usage', shopId], queryFn: () => fetchUsage(shopId!), enabled: !!shopId, retry: false, staleTime: 15_000, meta: { ambient: true } });
  const u = data?.[USAGE_KIND_KEY[kind]];
  const state = usageNoticeState(u, hasRole('owner'));
  if (!u || state === 'hidden') return null;
  const full = state === 'full';
  const t = TEXT[kind];
  return (
    <p
      role={full ? 'alert' : 'status'}
      className={`rounded-lg px-3 py-2 text-xs ${full ? 'bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200' : 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-100'}`}
    >
      {full ? (
        <>
          <b>{t.what.charAt(0).toUpperCase() + t.what.slice(1)} limitiniz dolu ({usageText(u.used, u.limit)}).</b> Yeni kayıt eklenemez; var olan
          kayıtlarınız etkilenmez. {t.fix}
        </>
      ) : (
        <>
          {t.what.charAt(0).toUpperCase() + t.what.slice(1)} hakkınız: {usageText(u.used, u.limit)} ({u.remaining} hak kaldı).
        </>
      )}
    </p>
  );
}
