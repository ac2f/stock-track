/** HTML kaçışı (işletme adı gibi kullanıcı verisi sayfaya yazılırken). */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export type UnsubPageState =
  | { kind: 'invalid' }
  | { kind: 'done' | 'resubscribed'; shopName: string; target: 'email' | 'whatsapp' | 'all'; token: string };

const CHANNEL_TEXT = { email: 'e-posta', whatsapp: 'WhatsApp', all: 'e-posta ve WhatsApp' } as const;

/** Vazgeçme onay sayfası: betik yok, yalnız düz HTML + tek form (geri al). */
export function unsubscribePage(s: UnsubPageState): string {
  const head =
    '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>Bildirim tercihi</title>' +
    '<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:0 1rem;color:#1e293b}' +
    'button{font:inherit;padding:.5rem 1rem;border-radius:.5rem;border:1px solid #94a3b8;background:#fff;cursor:pointer}</style></head><body>';
  if (s.kind === 'invalid') {
    return `${head}<h1>Bağlantı geçersiz</h1><p>Bu vazgeçme bağlantısı geçersiz ya da bozulmuş. Bildirimleri kapatmak için işletmeyle iletişime geçebilirsiniz.</p></body></html>`;
  }
  const shop = escapeHtml(s.shopName || 'İşletme');
  const ch = CHANNEL_TEXT[s.target];
  if (s.kind === 'resubscribed') {
    return `${head}<h1>Tercihiniz güncellendi</h1><p>${shop} işletmesinden ${ch} ile iş durumu bildirimleri yeniden açıldı.</p></body></html>`;
  }
  return (
    `${head}<h1>Bildirimler kapatıldı</h1><p>${shop} işletmesinden artık ${ch} ile iş durumu bildirimi almayacaksınız.</p>` +
    `<p style="font-size:14px;color:#64748b">Bu iletiler yalnızca işinizle ilgili bilgilendirmelerdir; reklam göndermeyiz.</p>` +
    `<form method="post" action="?t=${encodeURIComponent(s.token)}"><input type="hidden" name="undo" value="1"><button type="submit">Yanlışlıkla oldu, geri aç</button></form></body></html>`
  );
}
