"use client";

import { useEffect } from "react";

/** Registra o service worker (só em produção, para não atrapalhar o desenvolvimento). */
export function RegistrarSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem service worker o app funciona normalmente, só não reabre offline.
    });
  }, []);
  return null;
}
