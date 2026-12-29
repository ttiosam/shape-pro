import { describe, expect, it } from "vitest";
import { codigoDoLink, erroCadastro, erroNovaSenha, linkNovaSenha, linkWhatsApp, normalizarTelefone } from "./acesso";

describe("recuperação de acesso", () => {
  it("normaliza o celular", () => {
    expect(normalizarTelefone("(85) 90000-0000")).toBe("+5585900000000");
    expect(normalizarTelefone("+55 85 90000-0000")).toBe("+5585900000000");
    expect(normalizarTelefone("9000")).toBeNull();
  });

  it("o código vai depois do # e volta igual", () => {
    const link = linkNovaSenha("https://exemplo.test", "a+b/c=");
    expect(new URL(link).search).toBe("");
    expect(codigoDoLink(new URL(link).hash)).toBe("a+b/c=");
    expect(codigoDoLink("")).toBeNull();
  });

  it("WhatsApp com e sem celular; o # do link sobrevive no texto", () => {
    const link = linkNovaSenha("https://exemplo.test", "abc");
    expect(linkWhatsApp("(85) 90000-0000", link)).toMatch(/^https:\/\/wa\.me\/5585900000000\?text=/);
    expect(linkWhatsApp(null, link)).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(new URL(linkWhatsApp(null, link)).searchParams.get("text")).toBe(link);
  });

  it("traduz os erros de senha", () => {
    expect(erroNovaSenha({ code: "same_password", message: "x" })).toMatch(/diferente/);
    expect(erroNovaSenha({ message: "x" })).toMatch(/Tente de novo/);
  });

  it("traduz os erros do cadastro e nunca mostra o texto em inglês", () => {
    expect(erroCadastro({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" })).toMatch(/e-mail de confirmação/);
    expect(erroCadastro({ message: "email rate limit exceeded" })).toMatch(/e-mail de confirmação/);
    expect(erroCadastro({ message: "User already registered" })).toMatch(/já tem cadastro/);
    expect(erroCadastro({ message: "Something odd" })).toMatch(/Não foi possível criar a conta/);
  });
});
