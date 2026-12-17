import { describe, expect, it } from "vitest";
import {
  crefValido,
  economiaAnual,
  formatarCentavos,
  idadeEmAnos,
  podeSeCadastrar,
  registroDoCadastro,
  registroValido,
  textoRegistro,
} from "./regras";

describe("idade e cadastro", () => {
  const ref = new Date("2026-12-11T12:00:00");
  it("calcula a idade antes e depois do aniversário", () => {
    expect(idadeEmAnos("2008-12-11", ref)).toBe(18);
    expect(idadeEmAnos("2008-12-12", ref)).toBe(17);
    expect(idadeEmAnos("1990-01-01", ref)).toBe(36);
  });
  it("bloqueia menores de 18", () => {
    expect(podeSeCadastrar("2008-12-12", ref)).toBe(false);
    expect(podeSeCadastrar("2008-12-11", ref)).toBe(true);
  });
  it("rejeita data inválida", () => {
    expect(() => idadeEmAnos("abc", ref)).toThrow();
  });
});

describe("dinheiro", () => {
  it("formata centavos em reais", () => {
    expect(formatarCentavos(20000).replace(/\s/g, " ")).toBe("R$ 200,00");
    expect(formatarCentavos(null)).toBe("—");
  });
  it("calcula a economia do plano anual", () => {
    expect(economiaAnual(11900, 9900)).toBe(24000);
    expect(economiaAnual(9900, 11900)).toBe(0);
  });
});

describe("CREF", () => {
  it("aceita os formatos G e P", () => {
    expect(crefValido("012345-G")).toBe(true);
    expect(crefValido("12345-p")).toBe(true);
    expect(crefValido("12345")).toBe(false);
  });
});

describe("registros profissionais", () => {
  it("valida o número conforme o conselho", () => {
    expect(registroValido("CREF", "012345-g")).toBe(true);
    expect(registroValido("CREF", "12345")).toBe(false);
    expect(registroValido("CRM", "12345")).toBe(true);
    expect(registroValido("CRN", "1234-P")).toBe(true);
    expect(registroValido("CREFITO", "12a")).toBe(false);
    expect(registroValido("OUTRO", "1")).toBe(false);
  });

  it("mostra assinaturas antigas como CREF e as novas como gravadas", () => {
    expect(textoRegistro("1-G/CE")).toBe("CREF 1-G/CE");
    expect(textoRegistro("CRM 123/CE")).toBe("CRM 123/CE");
    expect(textoRegistro("Acesso liberado pelo administrador")).toBe("Acesso liberado pelo administrador");
    expect(textoRegistro(null)).toBe("");
    expect(registroDoCadastro({ conselho: "CREFITO", cref: "99", cref_uf: "SP" })).toBe("CREFITO 99/SP");
    expect(registroDoCadastro({ conselho: "LIBERADO_ADMIN", cref: null, cref_uf: null })).toBe(
      "Acesso liberado pelo administrador",
    );
  });
});

describe("tipo de conta no admin", () => {
  it("lê o tipo pelo papel e pelo conselho", async () => {
    const { tipoDaConta } = await import("./regras");
    expect(tipoDaConta("cliente")).toBe("cliente");
    expect(tipoDaConta("profissional", { conselho: "CRM" })).toBe("CRM");
    expect(tipoDaConta("profissional", null)).toBe("CREF");
    expect(tipoDaConta("profissional", { conselho: "LIBERADO_ADMIN" })).toBe("LIBERADO_ADMIN");
    expect(tipoDaConta("medico")).toBeNull();
  });

  it("monta as opções de plano só com o que tem preço", async () => {
    const { opcoesAtivacao } = await import("./regras");
    const r = opcoesAtivacao([
      { codigo: "avulsa", nome: "Avaliação avulsa", preco_avulso_centavos: 20000, preco_mensal_centavos: null, preco_anual_mensal_centavos: null, dias_acesso_avulso: 30 },
      { codigo: "evolucao", nome: "Evolução", preco_avulso_centavos: null, preco_mensal_centavos: 11900, preco_anual_mensal_centavos: 9900 },
    ]);
    expect(r.map((o) => o.valor)).toEqual(["avulsa:avulsa", "evolucao:mensal", "evolucao:anual"]);
    expect(r[0]?.rotulo).toBe("Avaliação avulsa (30 dias)");
  });
});
