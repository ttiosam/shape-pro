import { Avatar } from "@/components/Avatar";
import { postar } from "@/lib/comunidade-acoes";
import type { Usuario } from "@/lib/dados";

export function Compor({ eu, comunidade, voltar }: { eu: Usuario; comunidade?: string; voltar: string }) {
  return (
    <form action={postar} className="compor">
      <Avatar nome={eu.nome} path={eu.avatar_path} tamanho={40} />
      <label className="sr" htmlFor="texto-post">Escreva um post</label>
      <textarea id="texto-post" name="texto" rows={2} maxLength={1000} placeholder="Conte um treino, uma vitória, uma dica…" required />
      {comunidade && <input type="hidden" name="comunidade" value={comunidade} />}
      <input type="hidden" name="voltar" value={voltar} />
      <button type="submit">Postar</button>
    </form>
  );
}
