"use client";

import { useRef, useState } from "react";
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
  const [passo, setPasso] = useState(0);
  const passo1 = useRef<HTMLFieldSetElement>(null);

  function continuar() {
    const campos = passo1.current?.querySelectorAll<HTMLInputElement>("input[required], input[type=email], input[minlength]") ?? [];
    for (const c of campos) if (!c.reportValidity()) return;
    setErro(null);
    setPasso(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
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

  const etapas = ["Você", "Saúde e aceites", "Pronto"];
  const atual = enviado ? 2 : passo;
  const Etapas = (
    <ol className="etapas" aria-label="Etapas do cadastro">
      {etapas.map((e, i) => (
        <li key={e} className={i <= atual ? "feita" : ""} aria-current={i === atual ? "step" : undefined}>
          <span />
          {i + 1}. {e}
        </li>
      ))}
    </ol>
  );

  if (enviado) {
    return (
      <div className="pilha">
        {Etapas}
        <div className="cartao-cor azul pilha">
          <strong className="titulo-cartao">Conta criada!</strong>
          <span>
            Enviamos um link de confirmação para o seu e-mail. Abra o link neste aparelho para entrar
            {foto ? " e a sua foto já aparece no perfil" : ""}.
          </span>
        </div>
        <p className="suave">Próximos passos: responder a anamnese e agendar a avaliação física na loja.</p>
      </div>
    );
  }

  return (
    <form className="formulario" action={enviar}>
      {Etapas}
      <fieldset ref={passo1} hidden={passo !== 0} className="sem-borda">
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
        Senha
        <input name="senha" type="password" required minLength={10} autoComplete="new-password" />
        <span className="suave">Mínimo de 10 caracteres.</span>
      </label>
      <button type="button" onClick={continuar}>
        Continuar
      </button>
      </fieldset>

      <fieldset hidden={passo !== 1} className="sem-borda">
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
      <label>
        Celular (opcional)
        <input name="telefone" type="tel" inputMode="tel" placeholder="(85) 90000-0000" autoComplete="tel" />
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
        <span>Quero receber ofertas da loja Meu Shape (opcional; nunca usa meus dados de saúde).</span>
      </label>

      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="linha">
        <button type="button" className="secundario" onClick={() => setPasso(0)}>
          Voltar
        </button>
        <button type="submit" disabled={carregando}>
          {carregando ? "Criando..." : "Criar conta"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
