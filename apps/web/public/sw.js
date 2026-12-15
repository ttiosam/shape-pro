/*
 * Service worker do Meu Shape.
 * - Arquivos estáticos do app (/_next/static): cache primeiro.
 * - Páginas da sessão de avaliação (/pro/avaliacoes/...) e do treino do aluno
 *   (/app/treino...): rede primeiro, com
 *   cópia local para reabrir a sessão sem internet.
 * - Ao sair da conta, as páginas guardadas são apagadas.
 * - Notificações push (lembretes, mensagens, avisos) e clique que abre o link.
 * Nada é guardado de outras páginas nem de chamadas ao banco.
 */
const ESTATICOS = "shape-estaticos-v2";
const PAGINAS = "shape-paginas-v3";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== ESTATICOS && k !== PAGINAS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === "/sair" || url.pathname === "/entrar") {
    e.waitUntil(caches.delete(PAGINAS));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then(
        (r) =>
          r ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copia = resp.clone();
              caches.open(ESTATICOS).then((c) => c.put(req, copia));
            }
            return resp;
          }),
      ),
    );
    return;
  }

  if (req.mode === "navigate" && (url.pathname.startsWith("/pro/avaliacoes/") || url.pathname.startsWith("/app/treino"))) {
    e.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copia = resp.clone();
            caches.open(PAGINAS).then((c) => c.put(url.pathname, copia));
          }
          return resp;
        })
        .catch(() =>
          caches.match(url.pathname, { cacheName: PAGINAS }).then(
            (r) =>
              r ||
              new Response("<!doctype html><meta charset=utf-8><title>Sem conexão</title><p>Sem conexão. Abra esta avaliação uma vez com internet para usá-la offline.</p>", {
                headers: { "content-type": "text/html; charset=utf-8" },
              }),
          ),
        ),
    );
  }
});

// Notificações push: só título, texto curto e link interno.
self.addEventListener("push", (e) => {
  let d = { titulo: "Meu Shape", corpo: "", link: "/app/notificacoes" };
  try {
    d = { ...d, ...e.data.json() };
  } catch {
    // payload vazio ou inválido
  }
  e.waitUntil(
    self.registration.showNotification(d.titulo, {
      body: d.corpo,
      data: { link: d.link },
      icon: "/marca/icone-192.png",
      badge: "/marca/icone-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const link = e.notification.data && typeof e.notification.data.link === "string" && e.notification.data.link.startsWith("/")
    ? e.notification.data.link
    : "/app/notificacoes";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if ("focus" in j) {
          j.navigate(link);
          return j.focus();
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
