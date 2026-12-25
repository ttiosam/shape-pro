/** Vídeo ou imagem no banner do Início. */
export function EscolhaBanner({ atual = "video" }: { atual?: "video" | "imagem" }) {
  return (
    <fieldset className="tamanhos">
      <legend>O que aparece no banner do Início?</legend>
      <label>
        <input type="radio" name="banner_tipo" value="video" defaultChecked={atual === "video"} />
        <span>Vídeo</span>
      </label>
      <label>
        <input type="radio" name="banner_tipo" value="imagem" defaultChecked={atual === "imagem"} />
        <span>Imagem</span>
      </label>
    </fieldset>
  );
}
