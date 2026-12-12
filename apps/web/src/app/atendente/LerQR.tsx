"use client";

import { useEffect, useRef, useState } from "react";

interface Detector {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opcoes: { formats: string[] }) => Detector;
  }
}

/** Lê o QR pela câmera (quando o navegador tem BarcodeDetector) e envia o formulário. */
export default function LerQR({ campo }: { campo: string }) {
  const [suportado, setSuportado] = useState(false);
  const [ativo, setAtivo] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => setSuportado(typeof window !== "undefined" && !!window.BarcodeDetector), []);

  useEffect(() => {
    if (!ativo) return;
    let parar = false;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const detector = new window.BarcodeDetector!({ formats: ["qr_code"] });
        while (!parar) {
          const achados = await detector.detect(v).catch(() => []);
          const valor = achados[0]?.rawValue;
          if (valor) {
            const input = document.querySelector<HTMLInputElement>(`input[name="${campo}"]`);
            if (input) {
              input.value = valor;
              input.form?.requestSubmit();
            }
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setFalha("Não foi possível abrir a câmera. Digite o código.");
      } finally {
        stream?.getTracks().forEach((t) => t.stop());
        if (!parar) setAtivo(false);
      }
    })();
    return () => {
      parar = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [ativo, campo]);

  if (!suportado) return null;
  return (
    <div>
      {ativo ? (
        <>
          <video ref={video} muted playsInline style={{ width: "100%", maxWidth: 360 }} aria-label="Câmera para leitura do QR" />
          <button type="button" className="secundario" onClick={() => setAtivo(false)}>
            Fechar câmera
          </button>
        </>
      ) : (
        <button type="button" className="secundario" onClick={() => setAtivo(true)}>
          Ler QR com a câmera
        </button>
      )}
      {falha && <p className="erro">{falha}</p>}
    </div>
  );
}
