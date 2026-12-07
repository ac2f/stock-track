/**
 * WhatsApp Cloud API (Meta) istemcisi: kimlik (token + numara kimliği) çağrıda verilir; böylece sistemin genel kimliği de
 * işletmenin kendi numarası da aynı yoldan gider. Token hiçbir günlüğe/yanıta yazılmaz.
 *
 * Meta kuralı: işletmenin başlattığı sohbette ONAYLI ŞABLON gerekir; serbest metin yalnız müşterinin son mesajından
 * sonraki 24 saat içinde kabul edilir (çağıran bunu denetler: canSendFreeText).
 */
export interface WhatsappCreds {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
}

export type WhatsappPayload =
  | { kind: 'text'; text: string }
  | { kind: 'template'; name: string; lang: string; params: string[] };

export interface WhatsappSendResult {
  success: boolean;
  error?: string;
  messageId?: string;
}

/** Şablon/dil adı yalnız harf, rakam, alt çizgi (Meta kuralı); aksi halde istek gönderilmez. */
export const TEMPLATE_NAME_RE = /^[a-z0-9_]{1,80}$/;
export const TEMPLATE_LANG_RE = /^[a-z]{2}(_[A-Z]{2})?$/;

/** Cloud API gövdesi. `to` E.164 ("+90...") ya da rakam dizisi olabilir. */
export function buildWhatsappBody(to: string, payload: WhatsappPayload): Record<string, unknown> {
  const digits = to.replace(/\D/g, '');
  const base = { messaging_product: 'whatsapp', to: digits };
  if (payload.kind === 'text') return { ...base, type: 'text', text: { body: payload.text.slice(0, 4000) } };
  return {
    ...base,
    type: 'template',
    template: {
      name: payload.name,
      language: { code: payload.lang },
      components: payload.params.length
        ? [{ type: 'body', parameters: payload.params.map((text) => ({ type: 'text', text: text.slice(0, 1000) || '-' })) }]
        : [],
    },
  };
}

export async function sendWhatsapp(
  creds: WhatsappCreds,
  to: string,
  payload: WhatsappPayload,
  fetchFn: typeof fetch = fetch,
): Promise<WhatsappSendResult> {
  if (!/^\d{5,25}$/.test(creds.phoneNumberId)) return { success: false, error: 'WhatsApp numara kimliği geçersiz.' };
  if (payload.kind === 'template' && (!TEMPLATE_NAME_RE.test(payload.name) || !TEMPLATE_LANG_RE.test(payload.lang))) {
    return { success: false, error: 'WhatsApp şablon adı/dili geçersiz.' };
  }
  try {
    const res = await fetchFn(`https://graph.facebook.com/${encodeURIComponent(creds.apiVersion)}/${creds.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${creds.token}` },
      body: JSON.stringify(buildWhatsappBody(to, payload)),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 240);
      return { success: false, error: `WhatsApp ${res.status}: ${text}` };
    }
    const json = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[] };
    return { success: true, messageId: json.messages?.[0]?.id };
  } catch (err) {
    return { success: false, error: (err as Error).message.slice(0, 240) };
  }
}
