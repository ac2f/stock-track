import { FormatInput } from '../../components/ui/FormatInput';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { publicShowcase } from '../../api/showcase.api';
import { Spinner } from '../../components/ui/Loading';
import { apiErrorMessage } from '../../lib/toast';

/** Gönderilmeden önce görülen eksik (yoksa null). Asıl denetim sunucudadır. */
export function requestProblem(f: { name: string; phone: string; accepted: boolean; quantity: number }): string | null {
  if (!(f.quantity > 0)) return 'Önce yukarıdan miktarı yazın.';
  if (f.name.trim().length < 2) return 'Adınızı yazın.';
  if (f.phone.replace(/\D/g, '').length < 10) return 'Telefon numaranızı alan koduyla yazın.';
  if (!f.accepted) return 'Bilgilendirmeyi okuduğunuzu işaretleyin.';
  return null;
}

/** 📝 Vitrinden üye olmadan teklif isteği: hesaplayıcıda seçilenler, ad ve telefonla işletmeye gider. */
export function QuoteRequestForm({ slug, shopName, serviceTypeId, measure, quantity, summary }: {
  slug: string;
  shopName: string;
  serviceTypeId: string;
  measure: number | null;
  quantity: number;
  /** Seçilenlerin kısa özeti ("Kutu harf · 12 adet"). */
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      publicShowcase.requestQuote(slug, {
        serviceTypeId,
        ...(measure != null && { measure }),
        quantity,
        name: name.trim(),
        phone: phone.trim(),
        note: note.trim() || null,
        accepted,
      }),
    onSuccess: () => {
      setSent(summary);
      setOpen(false);
      setNote('');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  if (!open) {
    return (
      <div className="space-y-2">
        {sent && (
          <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900 dark:bg-green-950/30 dark:text-green-200">
            ✓ İsteğiniz {shopName} işletmesine iletildi ({sent}). Yazdığınız telefondan size dönecekler.
          </p>
        )}
        <button type="button" className="btn-primary w-full sm:w-auto" onClick={() => { setSent(null); setError(null); setOpen(true); }}>
          📝 {sent ? 'Başka bir şey için teklif iste' : 'Teklif iste'}
        </button>
      </div>
    );
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700"
      aria-label="Teklif iste"
      noValidate
      onChange={() => setError(null)}
      onSubmit={(e) => {
        e.preventDefault();
        const problem = requestProblem({ name, phone, accepted, quantity });
        setError(problem);
        if (!problem) send.mutate();
      }}
    >
      <p className="text-sm">
        <b>Teklif iste:</b> {summary}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="label">Adınız *</span>
          <input className="input" autoFocus autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Telefonunuz *</span>
          <FormatInput kind="phone" className="input" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="05xx xxx xx xx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
      </div>
      <label className="block">
        <span className="label">Notunuz (isteğe bağlı)</span>
        <textarea className="input min-h-[72px] py-2" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Yazı, renk, montaj yeri, ne zaman gerektiği…" />
      </label>
      <p className="text-xs text-slate-500">
        Adınız, telefonunuz ve notunuz teklif hazırlayabilmesi için {shopName} işletmesine iletilir ve onun kayıtlarında saklanır. Bu bilgilerden {shopName}
        {' '}sorumludur; nasıl kullanıldığını sormak, düzelttirmek ya da sildirmek için işletmeye başvurabilirsiniz (KVKK madde 11).
      </p>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        <span>Okudum; bilgilerimin {shopName} işletmesine iletileceğini anladım. *</span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary flex-1 sm:flex-none" disabled={send.isPending}>
          {send.isPending && <Spinner />} İsteği gönder
        </button>
        <button type="button" className="btn-secondary" disabled={send.isPending} onClick={() => setOpen(false)}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}
