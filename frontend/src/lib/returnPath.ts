/** Girişten sonra dönülecek sayfa (`/login?next=…`): oturumsuz okutulan etiket ya da açılan bağlantı kaybolmasın. */
export function loginPath(current: string): string {
  return safeNext(current) && current !== '/' ? `/login?next=${encodeURIComponent(current)}` : '/login';
}

/** Yalnız uygulamanın kendi sayfası; başka siteye yönlendirme kabul edilmez. */
export function safeNext(next: string | null): string | null {
  if (!next || !/^\/(?![/\\])/.test(next) || /[\\\s]/.test(next) || /^\/login(\W|$)/.test(next)) return null;
  return next;
}
