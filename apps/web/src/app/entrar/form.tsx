"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";

type Modo = "email" | "telefone";

export function FormEntrar({ destino }: { destino: string }) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("email");
  const [erro, setErro] = useState<string | null>(null);
  const [codigoEnviado, setCodigoEnviado] = useState(false);
  const [telefone, setTelefone] = useState("");

  async function entrarEmail(form: FormData) {
    setErro(null);
    const { error } = await supabaseNavegador().auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("senha")),
    });
    if (error) return setErro("E-mail ou senha incorretos, ou e-mail ainda não confirmado.");
    router.replace(destino);
    router.refresh();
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
    router.replace(destino);
    router.refresh();
  }

  return (
    <>
      <p className="linha">
        <button type="button" className={modo === "email" ? "" : "secundario"} onClick={() => setModo("email")}>
          E-mail e senha
        </button>
        <button type="button" className={modo === "telefone" ? "" : "secundario"} onClick={() => setModo("telefone")}>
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
        </form>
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

/** Converte "(85) 90000-0000" em "+5585900000000". */
function normalizarTelefone(bruto: string): string | null {
  const digitos = bruto.replace(/\D/g, "");
  const nacional = digitos.startsWith("55") && digitos.length >= 12 ? digitos.slice(2) : digitos;
  if (nacional.length < 10 || nacional.length > 11) return null;
  return `+55${nacional}`;
}
