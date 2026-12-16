import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Resumo } from "../resumo";
import { diferencaTexto, NOME_DIRECAO, num, SIMBOLO_DIRECAO, type LinhaComparacao } from "../avaliacao-fisica";
import { textoRegistro } from "../regras";

/** Paleta oficial do Meu Shape. */
const COR = {
  azul: "#00A7E1",
  marinho: "#003459",
  medio: "#007EA7",
  fundo: "#00171F",
  texto: "#0B1F2A",
  suave: "#5B7280",
  linha: "#D6E4EC",
  faixa: "#EEF7FB",
};

const s = StyleSheet.create({
  pagina: { paddingTop: 0, paddingBottom: 44, paddingHorizontal: 0, fontSize: 9.5, fontFamily: "Helvetica", color: COR.texto },
  faixa: { backgroundColor: COR.marinho, paddingHorizontal: 36, paddingVertical: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { height: 26, objectFit: "contain" },
  marca: { fontSize: 13, fontFamily: "Helvetica-Bold", color: "#FFFFFF", letterSpacing: 1 },
  tituloFaixa: { color: "#FFFFFF", fontSize: 10, letterSpacing: 2 },
  corpo: { paddingHorizontal: 36, paddingTop: 16 },
  titulo: { fontSize: 18, fontFamily: "Helvetica-Bold", color: COR.marinho },
  sub: { color: COR.suave, marginTop: 2 },
  ident: { flexDirection: "row", flexWrap: "wrap", marginTop: 10, backgroundColor: COR.faixa, borderRadius: 6, padding: 10 },
  identItem: { width: "33%", marginBottom: 6 },
  identRotulo: { fontSize: 7.5, color: COR.suave, textTransform: "uppercase", letterSpacing: 0.5 },
  identValor: { fontFamily: "Helvetica-Bold", marginTop: 1 },
  secao: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
    color: COR.marinho,
    marginTop: 16,
    marginBottom: 6,
    paddingBottom: 3,
    borderBottom: `1.5pt solid ${COR.azul}`,
  },
  teste: { fontFamily: "Helvetica-Bold", marginTop: 6, marginBottom: 2, color: COR.medio },
  linha: { flexDirection: "row", paddingVertical: 2.5, borderBottom: `0.5pt solid ${COR.linha}` },
  c1: { width: "45%" },
  c2: { width: "25%", textAlign: "right" },
  c3: { width: "30%", paddingLeft: 8, color: COR.suave },
  cab: { fontFamily: "Helvetica-Bold", color: COR.marinho },
  pequeno: { fontSize: 7.5, color: COR.suave, marginTop: 3 },
  fotos: { flexDirection: "row", gap: 8, marginTop: 4 },
  foto: { width: 150, height: 200, objectFit: "cover", borderRadius: 4 },
  rodape: { position: "absolute", bottom: 18, left: 36, right: 36, fontSize: 7.5, color: COR.suave, flexDirection: "row", justifyContent: "space-between" },
});

export interface FotoPdf {
  vista: string;
  /** Foto desta avaliação e, se houver, a da avaliação anterior (imagens JPEG ou PNG). */
  atual?: { data: Buffer; format: "jpg" | "png" };
  anterior?: { data: Buffer; format: "jpg" | "png" };
}

export interface ExtrasPdf {
  logo?: Buffer;
  comparacao?: { antes: string; depois: string; linhas: LinhaComparacao[] };
  fotos?: FotoPdf[];
}

function Linha({ a, b, c, cab }: { a: string; b?: string; c?: string; cab?: boolean }) {
  return (
    <View style={s.linha} wrap={false}>
      <Text style={[s.c1, cab ? s.cab : {}]}>{a}</Text>
      <Text style={[s.c2, cab ? s.cab : {}]}>{b ?? ""}</Text>
      <Text style={[s.c3, cab ? s.cab : {}]}>{c ?? ""}</Text>
    </View>
  );
}

function Ident({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.identItem}>
      <Text style={s.identRotulo}>{rotulo}</Text>
      <Text style={s.identValor}>{valor}</Text>
    </View>
  );
}

const valorComp = (v: number | undefined, unidade: string) =>
  v == null ? "—" : `${num(v, unidade === "" ? 2 : 1)}${unidade === "%" ? "%" : unidade ? ` ${unidade}` : ""}`;

export function DocumentoAvaliacao({ resumo: r, extras = {} }: { resumo: Resumo; extras?: ExtrasPdf }) {
  const h = r.cabecalho;
  const protocolos = r.composicao.map((c) => `${c.protocolo}${c.versao ? ` (v${c.versao})` : ""}`).join(", ");
  const comp = extras.comparacao;
  const grupos = comp ? [...new Set(comp.linhas.map((l) => l.grupo))] : [];
  return (
    <Document title={`Avaliação física - ${h.aluno}`} author="Meu Shape" language="pt-BR">
      <Page size="A4" style={s.pagina}>
        <View style={s.faixa} fixed>
          {extras.logo ? <Image style={s.logo} src={{ data: extras.logo, format: "png" }} /> : <Text style={s.marca}>MEU SHAPE</Text>}
          <Text style={s.tituloFaixa}>RELATÓRIO DE AVALIAÇÃO FÍSICA</Text>
        </View>

        <View style={s.corpo}>
          <Text style={s.titulo}>{h.aluno}</Text>
          <View style={s.ident}>
            <Ident rotulo="Idade" valor={`${h.idade} anos`} />
            <Ident rotulo="Sexo (protocolo)" valor={h.sexo} />
            <Ident rotulo="Data da avaliação" valor={h.realizadaEm ?? h.data ?? "—"} />
            <Ident rotulo="Profissional" valor={h.profissional ?? "—"} />
            <Ident rotulo="Registro profissional" valor={textoRegistro(h.cref) || "—"} />
            <Ident rotulo="Versão" valor={String(h.versao)} />
            {protocolos ? <Ident rotulo="Protocolo de composição" valor={protocolos} /> : null}
            {h.proximaReavaliacao ? <Ident rotulo="Próxima reavaliação" valor={h.proximaReavaliacao} /> : null}
          </View>

          {r.secoes.map((sec) => (
            <View key={sec.bloco}>
              <Text style={s.secao}>{sec.titulo}</Text>
              {sec.testes.map((t) => (
                <View key={t.nome} wrap={false}>
                  <Text style={s.teste}>{t.nome}</Text>
                  {t.itens.map((i) => (
                    <Linha key={i.codigo} a={i.rotulo} b={`${i.valor} ${i.unidade}`.trim()} c={i.classificacao} />
                  ))}
                </View>
              ))}
            </View>
          ))}

          {r.composicao.length > 0 && (
            <View wrap={false}>
              <Text style={s.secao}>Composição corporal por protocolo</Text>
              <View style={s.linha}>
                {["Protocolo", "% gordura", "Massa de gordura", "Massa livre de gord.", "Peso para a meta"].map((x) => (
                  <Text key={x} style={[{ width: "20%" }, s.cab]}>
                    {x}
                  </Text>
                ))}
              </View>
              {r.composicao.map((l) => (
                <View key={l.protocolo} style={s.linha}>
                  <Text style={{ width: "20%" }}>
                    {l.protocolo}
                    {l.versao ? ` (v${l.versao})` : ""}
                  </Text>
                  <Text style={{ width: "20%" }}>{l.percentualGordura ? `${l.percentualGordura}%` : "—"}</Text>
                  <Text style={{ width: "20%" }}>{l.massaGorda ? `${l.massaGorda} kg` : "—"}</Text>
                  <Text style={{ width: "20%" }}>{l.massaMagra ? `${l.massaMagra} kg` : "—"}</Text>
                  <Text style={{ width: "20%" }}>{l.pesoMeta ? `${l.pesoMeta} kg` : "—"}</Text>
                </View>
              ))}
              {r.composicao
                .filter((l) => l.formula)
                .map((l) => (
                  <Text key={`f-${l.protocolo}`} style={s.pequeno}>
                    Equação ({l.protocolo}): {l.formula}
                  </Text>
                ))}
              <Text style={s.pequeno}>
                Valores estimados por equação, não medidos diretamente. Massa livre de gordura não é o mesmo que massa muscular. Protocolos
                diferentes dão valores diferentes: compare sempre pelo mesmo protocolo.
              </Text>
            </View>
          )}

          {r.zonas.length > 0 && (
            <View wrap={false}>
              <Text style={s.secao}>Zonas de treino (Karvonen)</Text>
              {r.zonas.map((z) => (
                <Linha key={z.zona} a={`${z.zona} · ${z.nome}`} b={z.faixa} />
              ))}
            </View>
          )}

          {comp && comp.linhas.length > 0 && (
            <View>
              <Text style={s.secao}>
                Comparação com a avaliação anterior ({comp.antes} → {comp.depois})
              </Text>
              <View style={s.linha}>
                {["Indicador", comp.antes, comp.depois, "Diferença", "Evolução"].map((x, i) => (
                  <Text key={i} style={[{ width: i === 0 ? "32%" : "17%" }, s.cab]}>
                    {x}
                  </Text>
                ))}
              </View>
              {grupos.map((g) => (
                <View key={g}>
                  <Text style={s.teste}>{g}</Text>
                  {comp.linhas
                    .filter((l) => l.grupo === g)
                    .map((l) => (
                      <View key={l.codigo} style={s.linha} wrap={false}>
                        <Text style={{ width: "32%" }}>{l.rotulo}</Text>
                        <Text style={{ width: "17%" }}>{valorComp(l.antes, l.unidade)}</Text>
                        <Text style={{ width: "17%" }}>{valorComp(l.depois, l.unidade)}</Text>
                        <Text style={{ width: "17%" }}>{diferencaTexto(l)}</Text>
                        <Text style={{ width: "17%" }}>{l.direcao ? `${SIMBOLO_DIRECAO[l.direcao]} ${NOME_DIRECAO[l.direcao]}` : "—"}</Text>
                      </View>
                    ))}
                </View>
              ))}
              <Text style={s.pequeno}>
                Aumento ou redução não significa melhora ou piora por si só: a leitura depende do objetivo individual do aluno.
              </Text>
            </View>
          )}

          {r.postural.length > 0 && (
            <View>
              <Text style={s.secao}>Avaliação postural</Text>
              <Linha a="Achado" b="Grau" c="Vista" cab />
              {r.postural.map((p, i) => (
                <Linha key={i} a={p.achado + (p.obs ? ` (${p.obs})` : "")} b={p.grau} c={p.vista} />
              ))}
              {r.observacoesPosturais && <Text style={{ marginTop: 4 }}>{r.observacoesPosturais}</Text>}
              <Text style={s.pequeno}>Registro descritivo de observação visual; não é diagnóstico.</Text>
            </View>
          )}

          {extras.fotos && extras.fotos.length > 0 && (
            <View>
              <Text style={s.secao}>Registro fotográfico</Text>
              {extras.fotos.map((f) => (
                <View key={f.vista} wrap={false} style={{ marginBottom: 8 }}>
                  <Text style={s.teste}>{f.vista}</Text>
                  <View style={s.fotos}>
                    {f.anterior && (
                      <View>
                        <Image style={s.foto} src={f.anterior} />
                        <Text style={s.pequeno}>Anterior{comp ? ` (${comp.antes})` : ""}</Text>
                      </View>
                    )}
                    {f.atual && (
                      <View>
                        <Image style={s.foto} src={f.atual} />
                        <Text style={s.pequeno}>Esta avaliação</Text>
                      </View>
                    )}
                  </View>
                </View>
              ))}
              <Text style={s.pequeno}>Fotos incluídas com a autorização de uso de imagem do aluno. Dado pessoal sensível.</Text>
            </View>
          )}

          {r.observacoes && (
            <View wrap={false}>
              <Text style={s.secao}>Observações do profissional</Text>
              <Text>{r.observacoes}</Text>
            </View>
          )}

          {r.referencias.length > 0 && (
            <View wrap={false}>
              <Text style={s.secao}>Referências</Text>
              {r.referencias.map((x) => (
                <Text key={x} style={s.pequeno}>
                  • {x}
                </Text>
              ))}
            </View>
          )}

          <View style={{ marginTop: 24 }} wrap={false}>
            <Text>Avaliação assinada por {h.profissional ?? "—"}</Text>
            <Text style={s.sub}>{textoRegistro(h.cref) || "—"}</Text>
          </View>
        </View>

        <View style={s.rodape} fixed>
          <Text>Meu Shape · documento com dados de saúde. Compartilhe só com quem você escolher.</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
