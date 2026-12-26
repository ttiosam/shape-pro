"use client";

import { useEffect, useRef, useState } from "react";
import { SENHA_MINIMA, codigoDoLink, erroNovaSenha } from "@/lib/acesso";
import { supabaseNavegador } from "@/lib/supabase/browser";

type Estado = "conferindo" | "pronto" | "sem-link";

export function FormNovaSenha() {
  const codigo = useRef<string | null>(null);
  const [estado, setEstado] = useState<Estado>("conferindo");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    codigo.current = codigoDoLink(window.location.hash);
    if (codigo.current) return setEstado("pronto");
    // Quem veio pelo e-mail de "Esqueci a senha" já chega com a sessão aberta.
    supabaseNavegador()
      .auth.getUser()
      .then(({ data }) => setEstado(data.user ? "pronto" : "sem-link"))
      .catch(() => setEstado("sem-link"));
  }, []);

  async function salvar(form: FormData) {
    setErro(null);
    const senha = String(form.get("senha"));
    if (senha !== String(form.get("repetir"))) return setErro("As duas senhas estão diferentes.");
    setSalvando(true);
    try {
      const { auth } = supabaseNavegador();
      if (codigo.current) {
        // O link só é gasto aqui, quando a pessoa confirma a senha.
        const { error } = await auth.verifyOtp({ token_hash: codigo.current, type: "recovery" });
        if (error) {
          if (error.code === "otp_expired" || error.status === 403) return setEstado("sem-link");
          return setErro("Não foi possível conferir o link. Verifique a internet e tente de novo.");
        }
        codigo.current = null;
        window.history.replaceState(null, "", window.location.pathname);
      }
      const { error } = await auth.updateUser({ password: senha });
      if (error) return setErro(erroNovaSenha(error));
      // Navegação completa: o menu já pré-carregou /app sem sessão, e o roteador
      // reaproveitaria aquele desvio para a tela de entrar.
      window.location.replace("/app");
    } finally {
      setSalvando(false);
    }
  }

  if (estado === "conferindo") return <p className="suave">Conferindo o link...</p>;
  if (estado === "sem-link") {
    return (
      <div className="pilha">
        <p className="erro" role="alert">Este link não vale mais. Ele expira e só pode ser usado uma vez.</p>
        <p>
          Peça outro link para a loja ou use <a href="/entrar">Esqueci a senha</a> na tela de entrar.
        </p>
      </div>
    );
  }
  return (
    <form className="formulario" onSubmit={(e) => { e.preventDefault(); void salvar(new FormData(e.currentTarget)); }}>
      <label>
        Nova senha
        <input name="senha" type="password" required minLength={SENHA_MINIMA} autoComplete="new-password" />
        <span className="suave">Mínimo de {SENHA_MINIMA} caracteres.</span>
      </label>
      <label>
        Repita a nova senha
        <input name="repetir" type="password" required minLength={SENHA_MINIMA} autoComplete="new-password" />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar e entrar"}</button>
    </form>
  );
}
