/**
 * Gera supabase/seed_protocolos.sql a partir do catálogo em TypeScript, para
 * que o banco e o motor de cálculo usem exatamente os mesmos dados.
 * Uso: pnpm --filter @shape/protocolos gerar-seed
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BATERIAS, PROTOCOLOS_COMPOSICAO, TABELA_PRESSAO_PADRAO, TESTES } from "../src/index";

const destino = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "supabase",
  "seed_protocolos.sql",
);

const DOLAR = "$" + "json" + "$";
const txt = (s: string | null | undefined) => (s == null ? "null" : `'${s.replace(/'/g, "''")}'`);
const json = (v: unknown) => `${DOLAR}${JSON.stringify(v)}${DOLAR}::jsonb`;
const bool = (b: boolean | undefined) => (b ? "true" : "false");

const linhas: string[] = [
  "-- GERADO AUTOMATICAMENTE por packages/protocolos/scripts/gerar-seed.ts. Não edite à mão.",
  "-- Catálogo inicial do Anexo A. Tudo nasce inativo: o responsável técnico aprova e ativa.",
  "",
];

for (const t of TESTES) {
  linhas.push(
    "insert into saude.protocolo_teste (codigo, nome, bloco, objetivo, materiais, instrucoes, campos, derivadas, maximo, exige_experiencia, borg_ao_final, referencia) values (" +
      [
        txt(t.codigo),
        txt(t.nome),
        t.bloco,
        txt(t.objetivo),
        txt(t.materiais),
        txt(t.instrucoes),
        json(t.campos),
        json(t.derivadas ?? []),
        bool(t.maximo),
        bool(t.exigeExperiencia),
        bool(t.borgAoFinal),
        txt(t.referencia ?? null),
      ].join(", ") +
      ");",
  );
}
linhas.push("");

for (const p of PROTOCOLOS_COMPOSICAO) {
  linhas.push(
    "insert into saude.protocolo_composicao (codigo, nome, metodo, saida, variantes, populacao, referencia, status, observacao, versao) values (" +
      [
        txt(p.codigo),
        txt(p.nome),
        txt(p.metodo),
        txt(p.saida),
        json(p.variantes),
        txt(p.populacao),
        txt(p.referencia),
        `'${p.status}'`,
        txt(p.observacao ?? null),
        String(p.versao),
      ].join(", ") +
      ");",
  );
}
linhas.push("");

linhas.push(
  "insert into saude.tabela_normativa (codigo, indicador, fonte, faixas, observacao) values (" +
    [
      "'pressao_arterial'",
      "'pressao_arterial'",
      "'Diretriz Brasileira de Hipertensão Arterial 2025'",
      json(TABELA_PRESSAO_PADRAO),
      "'Estágios 2 e 3 a conferir no texto da diretriz. Pendente de aprovação do responsável técnico.'",
    ].join(", ") +
    ");",
);
linhas.push("");

for (const b of BATERIAS) {
  linhas.push(
    "insert into saude.bateria (codigo, nome, blocos, protocolos_composicao, observacao, padrao) values (" +
      [
        txt(b.codigo),
        txt(b.nome),
        `'{${b.blocos.join(",")}}'`,
        `'{${b.protocolosComposicao.join(",")}}'`,
        txt(b.observacao ?? null),
        "true",
      ].join(", ") +
      ");",
  );
  b.testes.forEach((t, i) =>
    linhas.push(
      `insert into saude.bateria_item (bateria_id, teste_codigo, ordem) select id, ${txt(t)}, ${i + 1} from saude.bateria where codigo = ${txt(b.codigo)};`,
    ),
  );
}

writeFileSync(destino, linhas.join("\n") + "\n");
console.log(
  `Seed gravado em ${destino} (${TESTES.length} testes, ${PROTOCOLOS_COMPOSICAO.length} protocolos, ${BATERIAS.length} baterias).`,
);
