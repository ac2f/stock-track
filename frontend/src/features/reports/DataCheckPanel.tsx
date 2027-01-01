import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eraseCustomerTraces, fetchDataCheck, releaseBankRows } from '../../api/dataCheck.api';
import { useAuth } from '../../context/AuthContext';
import { confirmDialog } from '../../components/ConfirmDialog';
import { formatDate, formatMoney, formatNumber } from '../../lib/format';

function Section({ title, hint, rows, children }: { title: string; hint: string; rows: { key: string; left: ReactNode; right?: ReactNode }[]; children?: ReactNode }) {
  if (!rows.length) return null;
  return (
    <section>
      <h3 className="font-semibold">
        {title} ({rows.length})
      </h3>
      <p className="text-sm text-slate-500">{hint}</p>
      <ul className="mt-1 max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <span className="min-w-0 break-words">{r.left}</span>
            {r.right && <span className="shrink-0 tabular-nums">{r.right}</span>}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}

/** Eski hatalardan kalmış olabilecek tutarsızlıklar. Açılınca taranır; düğmesine basılmadan hiçbir kayıt değişmez. */
export function DataCheckPanel() {
  const { isShopAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { data, isFetching, isError } = useQuery({ queryKey: ['data-check'], queryFn: fetchDataCheck, enabled: open && isShopAdmin });
  const refresh = () => qc.invalidateQueries({ queryKey: ['data-check'] });
  const release = useMutation({
    mutationFn: releaseBankRows,
    onSuccess: () => {
      void refresh();
      void qc.invalidateQueries({ queryKey: ['bank-transactions'] });
    },
  });
  const erase = useMutation({ mutationFn: eraseCustomerTraces, onSuccess: refresh });
  if (!isShopAdmin) return null;

  const traces = data?.traces;
  const traceTotal = traces ? Object.values(traces).reduce((a, b) => a + b, 0) : 0;
  const clean = data && !traceTotal && [data.bank, data.balances, data.warehouse, data.nameless, data.metres, data.formats].every((l) => !l.length);

  return (
    <details className="card" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">🔎 Veri kontrolü</summary>
      <p className="mt-2 text-sm text-slate-500">
        Eski sürümlerdeki hatalardan kalmış olabilecek kayıtları arar. Program hiçbirini kendiliğinden düzeltmez; düğmesi olanları siz başlatırsınız.
      </p>
      {isFetching && !data && <p className="mt-3 text-sm text-slate-500">Taranıyor…</p>}
      {isError && <p className="mt-3 text-sm text-red-600">Taranamadı. Paneli kapatıp yeniden açın.</p>}
      {clean && <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400">✓ Sorunlu kayıt bulunmadı.</p>}
      {data && !clean && (
        <div className="mt-3 space-y-5">
          <Section
            title="Silinmiş kayda bağlı banka hareketleri"
            hint="Eşleştiği tahsilat ya da gider silinmiş, hareket yine de “eşleşti” görünüyor. Açılırsa mutabakatta yeniden karşınıza çıkar."
            rows={data.bank.map((b) => ({ key: b.id, left: `${formatDate(b.day)} · ${b.description || 'Açıklamasız'}`, right: formatMoney(b.amount, b.currency) }))}
          >
            <button
              type="button"
              className="btn-secondary btn-sm mt-2"
              disabled={release.isPending}
              onClick={async () => {
                if (await confirmDialog({ title: 'Hareketler yeniden açılsın mı?', message: `Yukarıdaki ${data.bank.length} banka hareketi “eşleşmedi” olacak. Tutarlar ve cari değişmez.`, confirmText: 'Yeniden aç' }))
                  release.mutate(data.bank.map((b) => b.id));
              }}
            >
              Bu hareketleri yeniden aç
            </button>
          </Section>
          <Section
            title="Bakiyesi hareketlerini tutmayan müşteriler"
            hint="Listede görünen bakiye, ekstredeki hareketlerin toplamından farklı. Doğru tutar ekstredeki toplamdır. Yalnız listelenir."
            rows={data.balances.map((b) => ({ key: `${b.customerId}${b.currency ?? ''}`, left: b.name, right: `görünen ${formatMoney(b.stored, b.currency)} · ekstre ${formatMoney(b.ledger, b.currency)}` }))}
          />
          <Section
            title="Depoda fazla görünen mallar"
            hint="Depolardaki toplam, kalemin stok miktarından fazla. Doğru miktar stok miktarıdır. Yalnız listelenir."
            rows={data.warehouse.map((p) => ({ key: p.plateId, left: p.name, right: `depolar ${formatNumber(p.inWarehouses)} · stok ${formatNumber(p.inStock)}` }))}
          />
          <Section
            title="Türü silinmiş stok kalemleri"
            hint="Ürün türü silindiği için adı eksik görünüyor. Yalnız listelenir."
            rows={data.nameless.map((p) => ({ key: p.plateId, left: `${p.name}${p.sku ? ` · ${p.sku}` : ''}`, right: formatNumber(p.quantity) }))}
          />
          <Section
            title="Stoktan eksik düşmüş rulo ve şerit işleri"
            hint="Bu işlerde metre yerine adet düşmüş; rulo stokta olduğundan uzun görünüyor. Kalan metreyi ölçüp Stok sayımı ile düzeltin."
            rows={data.metres.map((m) => ({
              key: m.jobId,
              left: `${formatDate(m.day)} · ${m.plateName}${m.customer ? ` · ${m.customer}` : ''}${m.title ? ` · ${m.title}` : ''}`,
              right: `düşen ${formatNumber(m.consumed)} · gereken ${formatNumber(m.needed)} m · fark ${formatNumber(m.missing)} m`,
            }))}
          />
          <Section
            title="Biçimlenemeyen telefon, IBAN ve vergi numaraları"
            hint="Eksik, fazla ya da yanında not yazılı olduğu için tek biçime çevrilemedi; olduğu gibi duruyor. Kaydın kendi sayfasından düzeltin."
            rows={data.formats.map((r) => ({
              key: `${r.kind}-${r.id}-${r.field}`,
              left: `${{ customer: 'Müşteri', supplier: 'Tedarikçi', bank: 'Banka hesabı', business: 'Ayarlar' }[r.kind]} · ${r.name}`,
              right: `${r.field}: ${r.value.slice(0, 60)}`,
            }))}
          />
          {traces && traceTotal > 0 && (
            <section>
              <h3 className="font-semibold">Silinmiş müşterilerden kalan kişisel bilgiler</h3>
              <p className="text-sm text-slate-500">
                {[
                  traces.notices && `${traces.notices} gönderilmiş mesaj metni`,
                  traces.notifications && `${traces.notifications} bildirim`,
                  traces.addresses && `${traces.addresses} randevu adresi`,
                  traces.proofs && `${traces.proofs} prova onayındaki ad`,
                  traces.answers && `${traces.answers} teklif yanıtındaki ad ya da not`,
                ]
                  .filter(Boolean)
                  .join(', ')}
                . Tutarlar, tarihler, işler ve teklifler olduğu gibi kalır.
              </p>
              <button
                type="button"
                className="btn-danger-soft btn-sm mt-2"
                disabled={erase.isPending}
                onClick={async () => {
                  if (await confirmDialog({ title: 'Kişisel bilgiler temizlensin mi?', message: `${traceTotal} kayıttaki ad, adres ve mesaj metni silinecek. Bu işlem geri alınamaz.`, confirmText: 'Temizle', danger: true }))
                    erase.mutate();
                }}
              >
                Kalan bilgileri temizle
              </button>
            </section>
          )}
        </div>
      )}
    </details>
  );
}
