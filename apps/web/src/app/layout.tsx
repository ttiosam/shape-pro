import type { Metadata, Viewport } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import "./globals.css";
import { RegistrarSW } from "@/components/RegistrarSW";

const display = localFont({
  src: "../assets/fontes/Anton-Regular.ttf",
  variable: "--fonte-display",
  display: "swap",
});
const corpo = localFont({
  src: [
    { path: "../assets/fontes/Outfit-500.ttf", weight: "400" },
    { path: "../assets/fontes/Outfit-700.ttf", weight: "700" },
  ],
  variable: "--fonte-corpo",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Meu Shape", template: "%s · Meu Shape" },
  description: "Avaliação física, treino prescrito, comunidade e conquistas para evoluir todo dia.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Meu Shape", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#00171F",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${corpo.variable}`}>
      <body>
        <header className="topo">
          <Link href="/" className="marca" aria-label="Meu Shape, início">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/logo-branco.png" alt="Meu Shape" width={48} height={40} />
          </Link>
          <nav>
            <Link href="/app">Minha área</Link>
          </nav>
        </header>
        {children}
        <RegistrarSW />
      </body>
    </html>
  );
}
