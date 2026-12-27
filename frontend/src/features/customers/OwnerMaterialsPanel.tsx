import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchOwnerMaterials, type OwnerEntry } from '../../api/stock.api';
import { PdfViewer } from '../../components/PdfViewer';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { formatDate } from '../../lib/format';
import { amountText, entriesOf, leftText, ownerSummaryText, stockText } from '../../lib/ownerMaterials';
import { nameSlug } from '../../lib/statementFileName';
import { apiErrorMessage } from '../../lib/toast';
import type { Customer } from '../../types';
import { waLink, waPhone } from '../quotes/QuoteFollowUp';

const PAGE = 20;

/** Müşterinin sizdeki malzemesi: elde kalan ve hareketleri. Kalan mala dokununca yalnız onun hareketleri kalır. */
export function OwnerMaterialsPanel({ customer }: { customer: Pick<Customer, 'id' | 'name' | 'phone'> }) {
  const customerId = customer.id;
  const [pdfOpen, setPdfOpen] = useState(false);
  // Kesim, iptal, sayım hep bunu değiştirir: açılınca yeniden okunur.
  const { data, isLoading, error } = useQuery({
    queryKey: ['stock-movements', 'owner', customerId],
    queryFn: () => fetchOwnerMaterials(customerId),
    refetchOnMount: 'always',
  });
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  if (isLoading) return <LoadingBlock />;
  if (!data) return <p className="mt-3 text-sm text-red-600">{apiErrorMessage(error, 'Malzemesi okunamadı.')}</p>;
  if (!data.remaining.length && !data.entries.length) {
    return (
      <div className="mt-3">
        <EmptyState
          icon="📦"
          title="Bu müşterinin sizde malzemesi yok"
          hint="Getirdiği malzemeyi Stok › Yeni stok kalemi'nden “Müşteriye ait” seçerek girerseniz burada görünür."
        />
      </div>
    );
  }

  const active = data.remaining.find((r) => r.plateIds[0] === picked) ?? null;
  const entries = entriesOf(data.entries, active?.plateIds ?? null);
  const pick = (id: string | null) => {
    setPicked(id);
    setShown(PAGE);
  };

  return (
    <div className="mt-3 space-y-4 border-t border-slate-100 pt-3">
      {pdfOpen && (
        <PdfViewer
          title={`Malzeme dökümü · ${customer.name}`}
          path={`/customers/${customerId}/materials.pdf`}
          filename={`malzeme-${nameSlug(customer.name) || customerId.slice(0, 8)}.pdf`}
          fallbackPath={`/customers/${customerId}/materials/print`}
          shareable
          onClose={() => setPdfOpen(false)}
        />
      )}
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Elinizde kalan</h4>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPdfOpen(true)}>
              📄 Dökümü ver
            </button>
            {waPhone(customer.phone) && (
              <a
                className="btn-success btn-sm"
                href={waLink(customer.phone, ownerSummaryText(customer.name, data.remaining))}
                target="_blank"
                rel="noopener noreferrer"
                title="Kalan malı mesaj olarak yazar; mesajı siz gönderirsiniz"
              >
                WhatsApp
              </a>
            )}
          </div>
        </div>
        {data.remaining.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.remaining.map((r) => {
              const on = r === active;
              return (
                <li key={r.plateIds[0]}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(on ? null : r.plateIds[0])}
                    className={`h-full min-h-[44px] w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      on ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block break-words font-medium">{r.name}</span>
                    <span className="block text-slate-600">{stockText(r)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Hepsi kullanıldı ya da çıkarıldı.</p>
        )}
      </section>

      <section>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{active ? `Hareketleri: ${active.name}` : 'Bütün hareketler'}</h4>
          {active && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => pick(null)}>
              Hepsini göster
            </button>
          )}
        </div>
        {entries.length ? (
          <ul className="divide-y divide-slate-100">
            {entries.slice(0, shown).map((e) => (
              <EntryRow key={`${e.plateIds[0]}-${e.refId ?? ''}-${e.type}-${e.at}`} entry={e} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Kayıtlı hareket yok.</p>
        )}
        {entries.length > shown && (
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => setShown((n) => n + PAGE)}>
            Daha eski {Math.min(PAGE, entries.length - shown)} hareketi göster
          </button>
        )}
      </section>
    </div>
  );
}

function EntryRow({ entry: e }: { entry: OwnerEntry }) {
  const job = [e.jobName ?? e.name, e.quoteNo, e.forCustomer && `alıcı: ${e.forCustomer}`].filter(Boolean).join(' · ');
  return (
    <li className="flex items-start justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <div className="break-words">
          <span className="font-medium">{e.label}</span>
          <span className="text-slate-500"> · {formatDate(e.day ?? e.at)}</span>
        </div>
        <div className="break-words text-xs text-slate-500">{job}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className={`font-medium ${e.quantity > 0 ? 'text-emerald-700' : 'text-slate-900'}`}>{amountText(e)}</div>
        <div className="text-xs text-slate-500">{leftText(e)}</div>
      </div>
    </li>
  );
}
