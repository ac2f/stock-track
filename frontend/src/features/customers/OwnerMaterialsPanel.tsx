import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchOwnerMaterials } from '../../api/stock.api';
import { PdfViewer } from '../../components/PdfViewer';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { ownerSummaryText } from '../../lib/ownerMaterials';
import { nameSlug } from '../../lib/statementFileName';
import { apiErrorMessage } from '../../lib/toast';
import type { Customer } from '../../types';
import { waLink, waPhone } from '../quotes/QuoteFollowUp';
import { MaterialsShareToggle } from './MaterialsShareToggle';
import { OwnerMaterialsList } from './OwnerMaterialsList';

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
      <OwnerMaterialsList
        data={data}
        title="Elinizde kalan"
        actions={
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
        }
      />
      <MaterialsShareToggle customerId={customerId} />
    </div>
  );
}
