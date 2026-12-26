"use client";

import { useState } from "react";
import { normalizarTelefone } from "@/lib/acesso";
import { supabaseNavegador } from "@/lib/supabase/browser";

type Modo = "email" | "telefone" | "esqueci";

/**
 * Navegação completa: o menu já pré-carregou /app sem sessão, e o roteador
 * reaproveitaria aquele desvio, devolvendo a pessoa para esta tela.
 */
function abrir(destino: string) {
  window.location.replace(destino);
}

export function FormEntrar({ destino }: { destino: string }) {
  const [modo, setModo] = useState<Modo>("email");
  const [erro, setErro] = useState<string | null>(null);
  const [codigoEnviado, setCodigoEnviado] = useState(false);
  const [telefone, setTelefone] = useState("");
  const [linkEnviado, setLinkEnviado] = useState(false);

  function trocarModo(novo: Modo) {
    setErro(null);
    setLinkEnviado(false);
    setModo(novo);
  }

  async function entrarEmail(form: FormData) {
    setErro(null);
    const { error } = await supabaseNavegador().auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("senha")),
    });
    if (error) return setErro("E-mail ou senha incorretos, ou e-mail ainda não confirmado.");
    abrir(destino);
  }

  async function pedirLink(form: FormData) {
    setErro(null);
    const { error } = await supabaseNavegador().auth.resetPasswordForEmail(String(form.get("email")), {
      redirectTo: `${window.location.origin}/auth/callback?proximo=/nova-senha`,
    });
    if (error) return setErro("Não foi possível enviar o e-mail agora. Fale com a loja: a equipe consegue gerar um link para você.");
    setLinkEnviado(true);
  }

  async function pedirCodigo(form: FormData) {
    setErro(null);
    const tel = normalizarTelefone(String(form.get("telefone")));
    if (!tel) return setErro("Informe o celular com DDD.");
    const { error } = await supabaseNavegador().auth.signInWithOtp({
      phone: tel,
      options: { shouldCreateUser: false },
    });
    if (error) return setErro("Não foi possível enviar o código. Confira o número cadastrado.");
    setTelefone(tel);
    setCodigoEnviado(true);
  }

  async function confirmarCodigo(form: FormData) {
    setErro(null);
    const { error } = await supabaseNavegador().auth.verifyOtp({
      phone: telefone,
      token: String(form.get("codigo")),
      type: "sms",
    });
    if (error) return setErro("Código inválido ou expirado.");
    abrir(destino);
  }

  return (
    <>
      <p className="linha">
        <button type="button" className={modo !== "telefone" ? "" : "secundario"} onClick={() => trocarModo("email")}>
          E-mail e senha
        </button>
        <button type="button" className={modo === "telefone" ? "" : "secundario"} onClick={() => trocarModo("telefone")}>
          Código por SMS
        </button>
      </p>
      {modo === "email" && (
        <form className="formulario" action={entrarEmail}>
          <label>
            E-mail
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            Senha
            <input name="senha" type="password" required autoComplete="current-password" />
          </label>
          <button type="submit">Entrar</button>
          <button type="button" className="secundario" onClick={() => trocarModo("esqueci")}>
            Esqueci a senha
          </button>
        </form>
      )}
      {modo === "esqueci" && !linkEnviado && (
        <form className="formulario" action={pedirLink}>
          <p className="suave" style={{ margin: 0 }}>Informe o e-mail do cadastro para receber um link e criar outra senha.</p>
          <label>
            E-mail
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <button type="submit">Enviar link</button>
          <button type="button" className="secundario" onClick={() => trocarModo("email")}>
            Voltar
          </button>
        </form>
      )}
      {modo === "esqueci" && linkEnviado && (
        <p role="status">
          Se este e-mail tiver cadastro, o link chega em alguns minutos. Abra neste mesmo navegador e olhe também o spam. Se não chegar,
          fale com a loja.
        </p>
      )}
      {modo === "telefone" && !codigoEnviado && (
        <form className="formulario" action={pedirCodigo}>
          <label>
            Celular cadastrado
            <input name="telefone" type="tel" inputMode="tel" required placeholder="(85) 90000-0000" />
          </label>
          <button type="submit">Enviar código</button>
        </form>
      )}
      {modo === "telefone" && codigoEnviado && (
        <form className="formulario" action={confirmarCodigo}>
          <label>
            Código recebido por SMS
            <input name="codigo" inputMode="numeric" autoComplete="one-time-code" required />
          </label>
          <button type="submit">Confirmar</button>
        </form>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <p className="suave">
        Ainda não tem conta? <a href="/cadastro">Criar conta</a>
      </p>
    </>
  );
}
