import Link from "next/link";
import TrechoVideo from "@/components/TrechoVideo";
import { andamento, diaPorExtenso, meioDia, urlTemporada, type Temporada } from "@/lib/temporadas";

/** Fundo padrão enquanto a arte não chega: faixas de movimento na cor da marca. */
export function ArtePadrao({ nome, numero }: { nome: string; numero: number }) {
  return (
    <span className="arte-padrao">
      <svg viewBox="0 0 390 260" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="#FFFFFF" strokeLinecap="round" opacity="0.35">
          <path d="M-20 250C120 230 250 140 420 0" strokeWidth="26" />
          <path d="M-20 200C110 180 230 100 420 -40" strokeWidth="6" />
          <path d="M60 290C190 250 300 170 420 70" strokeWidth="10" />
        </g>
      </svg>
      <span className="rotulo">Temporada {numero}</span>
      <strong>{nome}</strong>
    </span>
  );
}

/** Banner oficial no Início (1080 × 720): trecho do vídeo sem som, ou a arte. Embaixo, o botão para a página do evento. */
export function BannerTemporada({ t }: { t: Temporada }) {
  const arte = urlTemporada(t.banner_path);
  const trecho = urlTemporada(t.banner_video_path);
  const a = andamento(t);
  return (
    <div className="banner-temporada">
      {trecho && <TrechoVideo src={trecho} capa={arte} />}
      <Link href="/app/temporada">
        {trecho ? (
          <span className="espaco-trecho" />
        ) : arte ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={arte} alt="" width={1080} height={720} />
        ) : (
          <ArtePadrao nome={t.nome} numero={t.numero} />
        )}
        <span className="banner-temporada-pe">
          <span>
            <strong>Temporada {t.nome}</strong>
            <span>{a.comecou ? `Semana ${a.semana} de ${a.semanas}` : `Começa em ${diaPorExtenso(meioDia(t.inicio))}`}</span>
          </span>
          <span className="botao">Ver a temporada</span>
        </span>
      </Link>
    </div>
  );
}

export function VideoLancamento({ t }: { t: Temporada }) {
  const src = urlTemporada(t.video_path);
  if (t.video_youtube)
    return (
      <iframe
        className="video-temporada youtube"
        src={`https://www.youtube-nocookie.com/embed/${t.video_youtube}?rel=0&playsinline=1`}
        title={`Vídeo de lançamento da temporada ${t.nome}`}
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        loading="lazy"
      />
    );
  if (!src) return null;
  return <video className="video-temporada" src={src} poster={urlTemporada(t.video_capa_path) ?? undefined} controls playsInline preload="metadata" />;
}
