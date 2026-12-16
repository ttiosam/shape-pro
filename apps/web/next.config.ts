import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@shape/protocolos"],
  serverExternalPackages: ["@react-pdf/renderer"],
  // Fontes e logo lidos do disco pela rota do card para Stories.
  outputFileTracingIncludes: {
    "/app/comunidade/stories/imagem": ["./src/assets/fontes/**", "./public/marca/logo-branco.png"],
    // Logo do relatório em PDF.
    "/app/avaliacoes/[id]/pdf": ["./public/marca/logo-branco.png"],
    "/c/[token]/pdf": ["./public/marca/logo-branco.png"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
