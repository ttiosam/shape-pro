import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { RegistrarSW } from "@/components/RegistrarSW";

export const metadata: Metadata = {
  title: "SHAPE PRO",
  description: "Avaliação física, treino prescrito e acompanhamento da SHAPE.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0e0f11",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="topo">
          <Link href="/" className="marca">
            SHAPE PRO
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
