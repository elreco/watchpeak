// The worker itself contains the offline view. Never store pages, API data or OAuth responses.
const messages = {
  fr: ['Vous êtes hors ligne', 'Vérifiez votre connexion pour retrouver Watch Peak.', 'Réessayer'],
  en: ['You’re offline', 'Check your connection to get back to Watch Peak.', 'Try again'],
  es: ['Sin conexión', 'Comprueba tu conexión para volver a Watch Peak.', 'Reintentar'],
  de: ['Du bist offline', 'Prüfe deine Verbindung, um Watch Peak wieder zu öffnen.', 'Erneut versuchen'],
  it: ['Sei offline', 'Controlla la connessione per tornare a Watch Peak.', 'Riprova'],
  pt: ['Você está offline', 'Confira sua conexão para voltar ao Watch Peak.', 'Tentar novamente'],
}

function offline(url) {
  const wanted = url.searchParams.get('lang') || self.navigator.language.split('-')[0]
  const lang = Object.hasOwn(messages, wanted) ? wanted : 'fr'
  const [title, detail, retry] = messages[lang]
  return new Response(
    `<!doctype html><html lang="${lang}"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#0d0e15"><title>${title} · Watch Peak</title>
    <style>
      body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;
        background:#0d0e15;color:#faf9ff;text-align:center;font:1rem/1.5 system-ui}
      main{padding:24px;max-width:22rem}b{color:#c3b4ff}h1{font-size:1.75rem;margin:24px 0 0}
      p{color:#c7c5d5;margin:8px 0 24px}a{display:inline-block;border-radius:12px;padding:12px 24px;
        color:#16112b;background:#c3b4ff;text-decoration:none;font-weight:650}
    </style>
    <main><b>Watch Peak</b><h1>${title}</h1><p>${detail}</p><a href="">${retry}</a></main></html>`,
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  )
}

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.mode !== 'navigate') return
  const url = new URL(request.url)
  if (
    url.origin !== self.location.origin ||
    /^\/(?:api\/|auth\/|ui\/|v1\/|mcp\b|health\b|assets\/)/.test(url.pathname)
  )
    return
  event.respondWith(fetch(request).catch(() => offline(url)))
})
