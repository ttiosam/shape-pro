import { Demo } from "./Demo";

export const metadata = { title: "Prévia: tríceps testa em 3D", robots: { index: false } };

export default function Pagina() {
  return (
    <main style={{ maxWidth: 480 }}>
      <p className="suave" style={{ marginBottom: 0 }}>
        Prévia para aprovação · arraste a animação para girar
      </p>
      <Demo />
    </main>
  );
}
