"use client";

import { useState } from "react";
import type { DocumentoLegal } from "@/lib/dados";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { IDADE_MINIMA, podeSeCadastrar } from "@/lib/regras";
import { EscolherFoto } from "@/components/EscolherFoto";
import { enviarAvatar, guardarAvatarPendente } from "@/lib/avatar-navegador";

function mensagemErro(msg: string): string {
  if (/MENOR_DE_IDADE|maiores de 18/i.test(msg)) return "O cadastro é permitido apenas para maiores de 18 anos.";
  if (/ACEITE_PENDENTE|Aceite obrigatório/i.test(msg)) return "Aceite os termos e o consentimento de dados de saúde para continuar.";
  if (/already registered/i.test(msg)) return "Este e-mail já tem cadastro. Tente entrar.";
  if (/Database error/i.test(msg)) return "Não foi possível criar a conta. Confira a data de nascimento e os aceites.";
  return msg;
}

export function FormCadastro({ documentos }: { documentos: DocumentoLegal[] }) {
  const porTipo = Object.fromEntries(documentos.map((d) => [d.tipo, d]));
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [nome, setNome] = useState("");
  const [foto, setFoto] = useState<{ blob: Blob; previa: string } | null>(null);

  async function enviar(form: FormData) {
    setErro(null);
    const nascimento = String(form.get("data_nascimento") ?? "");
    if (!nascimento || !podeSeCadastrar(nascimento)) {
      setErro(`O cadastro é permitido apenas para maiores de ${IDADE_MINIMA} anos.`);
      return;
    }
    const aceites: string[] = [];
    if (form.get("termos") === "on") {
      if (porTipo.termos_uso) aceites.push(porTipo.termos_uso.id);
      if (porTipo.politica_privacidade) aceites.push(porTipo.politica_privacidade.id);
    }
    if (form.get("saude") === "on" && porTipo.consentimento_saude) aceites.push(porTipo.consentimento_saude.id);
    if (form.get("fotos") === "on" && porTipo.consentimento_fotos) aceites.push(porTipo.consentimento_fotos.id);
    if (form.get("marketing") === "on" && porTipo.marketing) aceites.push(porTipo.marketing.id);

    setCarregando(true);
    const supabase = supabaseNavegador();
    const { data, error } = await supabase.auth.signUp({
      email: String(form.get("email")),
      password: String(form.get("senha")),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?proximo=/app`,
        data: {
          nome: String(form.get("nome")).trim(),
          data_nascimento: nascimento,
          sexo: String(form.get("sexo")),
          telefone: String(form.get("telefone") ?? "").trim() || null,
          aceites,
        },
      },
    });
    if (!error && foto) {
      // Com confirmação de e-mail ainda não há sessão: a foto fica no aparelho
      // e é enviada no primeiro acesso.
      if (data.session && data.user) {
        await enviarAvatar(supabase, data.user.id, foto.blob).catch(() => guardarAvatarPendente(foto.previa));
      } else {
        guardarAvatarPendente(foto.previa);
      }
    }
    setCarregando(false);
    if (error) setErro(mensagemErro(error.message));
    else setEnviado(true);
  }

  if (enviado) {
    return <p>Conta criada. Enviamos um link de confirmação para o seu e-mail.</p>;
  }

  return (
    <form className="formulario" action={enviar}>
      <EscolherFoto
        nome={nome}
        onFoto={(blob, previa) => setFoto(blob && previa ? { blob, previa } : null)}
      />
      <label>
        Nome completo
        <input
          name="nome"
          required
          minLength={2}
          autoComplete="name"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <label>
        E-mail
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label>
        Celular (opcional)
        <input name="telefone" type="tel" inputMode="tel" placeholder="(85) 90000-0000" autoComplete="tel" />
      </label>
      <label>
        Senha
        <input name="senha" type="password" required minLength={10} autoComplete="new-password" />
        <span className="suave">Mínimo de 10 caracteres.</span>
      </label>
      <label>
        Data de nascimento
        <input name="data_nascimento" type="date" required />
      </label>
      <label>
        Sexo biológico
        <select name="sexo" required defaultValue="">
          <option value="" disabled>Selecione</option>
          <option value="feminino">Feminino</option>
          <option value="masculino">Masculino</option>
        </select>
        <span className="suave">Usado apenas nas equações da avaliação física.</span>
      </label>

      <label className="check">
        <input type="checkbox" name="termos" required />
        <span>
          Li e aceito os <a href="/legal/termos_uso" target="_blank">termos de uso</a> e a{" "}
          <a href="/legal/politica_privacidade" target="_blank">política de privacidade</a>.
        </span>
      </label>

      {porTipo.consentimento_saude && (
        <div className="consentimento-saude">
          <p>
            <strong>Dados de saúde</strong>
          </p>
          <p>{porTipo.consentimento_saude.conteudo}</p>
          <label className="check">
            <input type="checkbox" name="saude" required />
            <span>Autorizo o tratamento dos meus dados de saúde (versão {porTipo.consentimento_saude.versao}).</span>
          </label>
        </div>
      )}

      <label className="check">
        <input type="checkbox" name="fotos" />
        <span>Autorizo fotos de avaliação postural e de evolução (opcional; posso mudar depois).</span>
      </label>
      <label className="check">
        <input type="checkbox" name="marketing" />
        <span>Quero receber ofertas da loja SHAPE (opcional; nunca usa meus dados de saúde).</span>
      </label>

      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="submit" disabled={carregando}>
        {carregando ? "Criando..." : "Criar conta"}
      </button>
    </form>
  );
}
