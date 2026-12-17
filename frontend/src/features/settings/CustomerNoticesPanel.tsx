import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  customerNoticesApi,
  matrixDirty,
  matrixItems,
  NOTICE_STATUS_LABELS,
  type NoticeChannel,
  type NoticeLogRow,
  type NoticeMatrix,
  type NoticeTypeRow,
} from '../../api/customerNotices.api';
import { useAuth } from '../../context/AuthContext';
import { Spinner, LoadingBlock } from '../../components/ui/Loading';
import { formatDateTime } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { FOREIGN_CHANNEL_HINT } from '../../lib/disclaimer';

const CHANNELS: { key: NoticeChannel; label: string }[] = [
  { key: 'email', label: 'E-posta' },
  { key: 'whatsapp', label: 'WhatsApp' },
];

const STATUS_STYLE: Record<NoticeLogRow['status'], string> = {
  sent: 'bg-emerald-100 text-emerald-800',
  failed: 'bg-red-100 text-red-800',
  retry: 'bg-amber-100 text-amber-800',
  pending: 'bg-slate-100 text-slate-600',
  skipped: 'bg-slate-100 text-slate-600',
};

/**
 * Ayarlar › Müşteri bildirimleri (yalnız işletme yöneticisi): şube başına tür × kanal anahtarları, şablonlar, WhatsApp
 * Business kimliği ve gönderim günlüğü. Bildirimler işlemseldir (iş durumu); reklam/kampanya için kullanılmaz.
 */
export function CustomerNoticesPanel({ active }: { active: boolean }) {
  const { isShopAdmin, shop } = useAuth();
  const qc = useQueryClient();
  const key = ['customer-notices', 'matrix', shop?.id];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: customerNoticesApi.matrix, enabled: active && isShopAdmin, retry: false });
  const [rows, setRows] = useState<NoticeTypeRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (data) setRows(data.types);
  }, [data]);

  const save = useMutation({
    mutationFn: () => customerNoticesApi.saveMatrix(matrixItems(rows ?? [])),
    onSuccess: (m) => {
      qc.setQueryData(key, m);
      setRows(m.types);
      toast.success('Müşteri bildirimi ayarları kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });

  if (!isShopAdmin) return <p className="text-sm text-slate-500">Müşteri bildirimlerini yalnızca işletme yöneticisi yönetir.</p>;
  if (isLoading || !rows || !data) return error ? <p className="text-sm text-red-600">{apiErrorMessage(error)}</p> : <LoadingBlock />;

  const dirty = matrixDirty(rows, data.types);
  const patch = (type: string, ch: NoticeChannel, p: Partial<NoticeTypeRow['channels'][NoticeChannel]>) =>
    setRows(rows.map((r) => (r.type === type ? { ...r, channels: { ...r.channels, [ch]: { ...r.channels[ch], ...p } } } : r)));

  return (
    <div className="space-y-4">
      <ChannelStrip status={data.channelStatus} daily={data.dailyLimit} />
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
        Bunlar işinizle ilgili <b>işlemsel bilgilendirmelerdir</b> (teklifiniz hazır, işiniz üretimde …). Reklam, kampanya ya da indirim duyurusu göndermeyin:
        ticari ileti izni (İYS) gerektirir. Müşteri her iletideki bağlantıdan bildirimleri kapatabilir; kapatan müşteriye gönderilmez. Varsayılan: hepsi kapalı.
      </p>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">WhatsApp: {FOREIGN_CHANNEL_HINT}</p>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-medium">Bildirim</th>
              {CHANNELS.map((c) => (
                <th key={c.key} className="w-24 px-2 py-1.5 text-center font-medium">
                  {c.label}
                </th>
              ))}
              <th className="w-24 py-1.5 text-right font-medium">Şablon</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <RowGroup key={r.type} row={r} vars={data.vars} open={open === r.type} onToggle={() => setOpen(open === r.type ? null : r.type)} patch={patch} status={data.channelStatus} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Spinner />} Kaydet
        </button>
        {dirty && <button className="btn-ghost" onClick={() => setRows(data.types)}>Değişiklikleri at</button>}
        {dirty && <span className="text-xs text-amber-600">Kaydedilmemiş değişiklik var.</span>}
      </div>

      <WhatsappIdentity status={data.channelStatus} onChanged={(m: NoticeMatrix['channelStatus']) => qc.setQueryData(key, { ...data, channelStatus: m })} />
      <NoticeLog />
    </div>
  );
}

function ChannelStrip({ status, daily }: { status: NoticeMatrix['channelStatus']; daily: NoticeMatrix['dailyLimit'] }) {
  const pill = (ok: boolean, text: string) => <span className={`badge ${ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{text}</span>;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      <span>
        E-posta:{' '}
        {status.email.provider === 'smtp' ? pill(true, 'SMTP hazır') : pill(status.email.ready, status.email.ready ? 'Geliştirme günlüğü (SMTP yok)' : 'SMTP tanımlı değil')}
      </span>
      <span>
        WhatsApp:{' '}
        {status.whatsapp.ready ? pill(true, status.whatsapp.source === 'shop' ? 'Kendi numaranız' : 'Sistem numarası') : pill(false, 'Bağlı değil')}
      </span>
      <span className="text-slate-500">
        Bugün: <b>{daily.used}</b>/{daily.limit ?? '∞'} bildirim
      </span>
    </div>
  );
}

function RowGroup({
  row,
  vars,
  open,
  onToggle,
  patch,
  status,
}: {
  row: NoticeTypeRow;
  vars: NoticeMatrix['vars'];
  open: boolean;
  onToggle: () => void;
  patch: (type: string, ch: NoticeChannel, p: Partial<NoticeTypeRow['channels'][NoticeChannel]>) => void;
  status: NoticeMatrix['channelStatus'];
}) {
  return (
    <>
      <tr className="border-b border-slate-100 align-top dark:border-slate-800">
        <td className="py-2 pr-2">
          <div className="font-medium">{row.label}</div>
          <div className="text-xs text-slate-500">{row.description}</div>
        </td>
        {CHANNELS.map((c) => (
          <td key={c.key} className="px-2 py-2 text-center">
            <label className="inline-flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                role="switch"
                aria-label={`${row.label} — ${c.label}`}
                checked={row.channels[c.key].enabled}
                onChange={(e) => patch(row.type, c.key, { enabled: e.target.checked })}
              />
              <span className="sr-only">{c.label}</span>
            </label>
          </td>
        ))}
        <td className="py-2 text-right">
          <button className="btn-ghost btn-sm" aria-expanded={open} onClick={onToggle}>
            {open ? 'Kapat' : 'Düzenle'}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-slate-100 dark:border-slate-800">
          <td colSpan={4} className="pb-3">
            <TemplateEditor row={row} vars={vars} patch={patch} status={status} />
          </td>
        </tr>
      )}
    </>
  );
}

function TemplateEditor({
  row,
  vars,
  patch,
  status,
}: {
  row: NoticeTypeRow;
  vars: NoticeMatrix['vars'];
  patch: (type: string, ch: NoticeChannel, p: Partial<NoticeTypeRow['channels'][NoticeChannel]>) => void;
  status: NoticeMatrix['channelStatus'];
}) {
  const em = row.channels.email;
  const wa = row.channels.whatsapp;
  const [waTo, setWaTo] = useState('');
  const test = useMutation({
    mutationFn: ({ channel }: { channel: NoticeChannel }) => customerNoticesApi.test(row.type, channel, channel === 'whatsapp' ? waTo : undefined),
    onSuccess: (r) => (r.status === 'sent' ? toast.success('Örnek gönderildi', r.recipient ?? undefined) : toast.error('Örnek gönderilemedi', r.error ?? undefined)),
    onError: (e) => toast.error('Örnek gönderilemedi', apiErrorMessage(e)),
  });
  const params = useMemo(() => wa.waTemplateParams.join(', '), [wa.waTemplateParams]);
  const [paramText, setParamText] = useState(params);
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="text-xs text-slate-500">
        Değişkenler:{' '}
        {vars.map((v) => (
          <code key={v.key} title={v.hint} className="mr-1.5 rounded bg-slate-100 px-1 dark:bg-slate-800">{`{${v.key}}`}</code>
        ))}
        — boş bırakırsanız varsayılan metin kullanılır.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <div className="text-xs font-semibold">E-posta</div>
          <label className="block text-xs">
            <span className="label">Konu</span>
            <input className="input" maxLength={200} value={em.subject ?? ''} placeholder={row.defaultSubject} onChange={(e) => patch(row.type, 'email', { subject: e.target.value })} />
          </label>
          <label className="block text-xs">
            <span className="label">Metin</span>
            <textarea className="input min-h-[5rem]" maxLength={1000} value={em.template ?? ''} placeholder={row.defaultBody} onChange={(e) => patch(row.type, 'email', { template: e.target.value })} />
          </label>
          <button className="btn-secondary btn-sm" disabled={test.isPending || !status.email.ready} onClick={() => test.mutate({ channel: 'email' })} title="Örnek e-posta kendi adresinize gider">
            Örnek gönder (kendi e-postama)
          </button>
        </div>
        <div className="space-y-2">
          <div className="text-xs font-semibold">WhatsApp</div>
          <label className="block text-xs">
            <span className="label">Serbest metin (yalnız müşteri son 24 saatte yazdıysa gider)</span>
            <textarea className="input min-h-[5rem]" maxLength={1000} value={wa.template ?? ''} placeholder={row.defaultBody} onChange={(e) => patch(row.type, 'whatsapp', { template: e.target.value })} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block text-xs">
              <span className="label">Onaylı şablon adı (Meta)</span>
              <input className="input" maxLength={80} value={wa.waTemplateName ?? ''} placeholder="ör. is_durumu" onChange={(e) => patch(row.type, 'whatsapp', { waTemplateName: e.target.value })} />
            </label>
            <label className="block text-xs">
              <span className="label">Dil</span>
              <input className="input" maxLength={12} value={wa.waTemplateLang} onChange={(e) => patch(row.type, 'whatsapp', { waTemplateLang: e.target.value })} />
            </label>
          </div>
          <label className="block text-xs">
            <span className="label">Şablon değişken sırası ({'{{1}}, {{2}} …'})</span>
            <input
              className="input"
              value={paramText}
              placeholder="musteri, is_no, durum"
              onChange={(e) => {
                setParamText(e.target.value);
                patch(row.type, 'whatsapp', { waTemplateParams: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) });
              }}
            />
          </label>
          <p className="text-[11px] text-slate-500">
            Meta, işletmenin başlattığı sohbette yalnız ONAYLI şablonla mesaj kabul eder. Şablon adı yoksa ve müşteri son 24 saatte yazmadıysa mesaj "atlandı" olur
            (iş/teklif ekranındaki WhatsApp düğmesiyle elle gönderebilirsiniz).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="input !w-44" inputMode="tel" placeholder="Telefonunuz: 0532 …" value={waTo} onChange={(e) => setWaTo(e.target.value)} aria-label="Örnek WhatsApp numarası" />
            <button className="btn-secondary btn-sm" disabled={test.isPending || !status.whatsapp.ready || !waTo.trim()} onClick={() => test.mutate({ channel: 'whatsapp' })}>
              Örnek gönder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WhatsappIdentity({ status, onChanged }: { status: NoticeMatrix['channelStatus']; onChanged: (s: NoticeMatrix['channelStatus']) => void }) {
  const [phoneNumberId, setPhoneNumberId] = useState(status.whatsapp.own?.phoneNumberId ?? '');
  const [token, setToken] = useState('');
  const save = useMutation({
    mutationFn: () => customerNoticesApi.saveWhatsapp(phoneNumberId.trim(), token.trim()),
    onSuccess: (s) => {
      setToken('');
      onChanged(s);
      toast.success('WhatsApp kimliği kaydedildi');
    },
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: customerNoticesApi.removeWhatsapp,
    onSuccess: (s) => {
      setPhoneNumberId('');
      onChanged(s);
      toast.success('Kimlik kaldırıldı');
    },
    onError: (e) => toast.error('Kaldırılamadı', apiErrorMessage(e)),
  });
  const own = status.whatsapp.own;
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="text-sm font-semibold">WhatsApp Business bağlantısı</div>
      <p className="text-xs text-slate-500">
        Kendi WhatsApp Business (Meta Cloud API) numaranızı bağlayabilirsiniz; bağlamazsanız sistem sahibinin genel numarası (varsa) kullanılır. Erişim jetonu şifreli saklanır
        ve bir daha gösterilmez. Hiçbiri yoksa hazır metinli <b>wa.me</b> düğmesi (iş/teklif ekranı) elle gönderim için her zaman çalışır.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="label">Numara kimliği (Phone Number ID)</span>
          <input className="input" inputMode="numeric" value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} maxLength={40} autoComplete="off" />
        </label>
        <label className="block text-xs">
          <span className="label">Erişim jetonu {own?.tokenSet && <span className="text-slate-400">(kayıtlı: ••••{own.tokenHint})</span>}</span>
          <input className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={own?.tokenSet ? 'Değiştirmek için yeni jeton yazın' : 'EAAG…'} autoComplete="new-password" maxLength={800} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={save.isPending || !phoneNumberId.trim() || token.trim().length < 20} onClick={() => save.mutate()}>
          {save.isPending && <Spinner />} Kaydet
        </button>
        {own && (
          <button className="btn-ghost btn-sm" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Kimliği kaldır
          </button>
        )}
      </div>
    </div>
  );
}

function NoticeLog() {
  const { shop } = useAuth();
  const [status, setStatus] = useState('');
  const { data, isFetching, refetch } = useQuery({ queryKey: ['customer-notices', 'log', shop?.id, status], queryFn: () => customerNoticesApi.log(status || undefined) });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-sm font-semibold">Gönderim günlüğü</div>
        <select className="input !w-auto !py-1 text-xs" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Durum süzgeci">
          <option value="">Hepsi</option>
          {(Object.keys(NOTICE_STATUS_LABELS) as NoticeLogRow['status'][]).map((s) => (
            <option key={s} value={s}>{NOTICE_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <button className="btn-ghost btn-sm" onClick={() => refetch()} disabled={isFetching}>Yenile</button>
      </div>
      {!data?.length ? (
        <p className="text-xs text-slate-500">Kayıt yok.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-1 pr-2 font-medium">Zaman</th>
                <th className="pr-2 font-medium">Bildirim</th>
                <th className="pr-2 font-medium">Kanal</th>
                <th className="pr-2 font-medium">Alıcı</th>
                <th className="pr-2 font-medium">Durum</th>
                <th className="font-medium">Ayrıntı</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 align-top dark:border-slate-800">
                  <td className="py-1 pr-2 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  <td className="pr-2">
                    {r.typeLabel}
                    {r.isTest && <span className="ml-1 text-slate-400">(örnek)</span>}
                  </td>
                  <td className="pr-2">{r.channel === 'email' ? 'E-posta' : 'WhatsApp'}</td>
                  <td className="pr-2 whitespace-nowrap">{r.recipient ?? '—'}</td>
                  <td className="pr-2">
                    <span className={`badge ${STATUS_STYLE[r.status]}`}>{NOTICE_STATUS_LABELS[r.status]}</span>
                    {r.attempts > 1 && <span className="ml-1 text-slate-400">{r.attempts}. deneme</span>}
                  </td>
                  <td className="break-words text-slate-500">{r.error ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
