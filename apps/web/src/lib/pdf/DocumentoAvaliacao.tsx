import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Resumo } from "../resumo";

// Tema neutro provisório (a identidade visual entra depois).
const s = StyleSheet.create({
  pagina: { padding: 36, fontSize: 10, fontFamily: "Helvetica", color: "#111" },
  marca: { fontSize: 9, letterSpacing: 2, color: "#555" },
  titulo: { fontSize: 18, fontFamily: "Helvetica-Bold", marginTop: 4 },
  sub: { color: "#555", marginTop: 2 },
  secao: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 6, borderBottom: "1pt solid #ccc", paddingBottom: 3 },
  teste: { fontFamily: "Helvetica-Bold", marginTop: 6, marginBottom: 2 },
  linha: { flexDirection: "row", paddingVertical: 2, borderBottom: "0.5pt solid #eee" },
  c1: { width: "45%" },
  c2: { width: "25%", textAlign: "right" },
  c3: { width: "30%", paddingLeft: 8, color: "#444" },
  cab: { fontFamily: "Helvetica-Bold", color: "#333" },
  pequeno: { fontSize: 8, color: "#555" },
  rodape: { position: "absolute", bottom: 20, left: 36, right: 36, fontSize: 8, color: "#777", flexDirection: "row", justifyContent: "space-between" },
});

function Linha({ a, b, c, cab }: { a: string; b?: string; c?: string; cab?: boolean }) {
  return (
    <View style={s.linha} wrap={false}>
      <Text style={[s.c1, cab ? s.cab : {}]}>{a}</Text>
      <Text style={[s.c2, cab ? s.cab : {}]}>{b ?? ""}</Text>
      <Text style={[s.c3, cab ? s.cab : {}]}>{c ?? ""}</Text>
    </View>
  );
}

export function DocumentoAvaliacao({ resumo: r }: { resumo: Resumo }) {
  const h = r.cabecalho;
  return (
    <Document title={`Avaliação física - ${h.aluno}`} author="Meu Shape" language="pt-BR">
      <Page size="A4" style={s.pagina}>
        <Text style={s.marca}>MEU SHAPE · AVALIAÇÃO FÍSICA</Text>
        <Text style={s.titulo}>{h.aluno}</Text>
        <Text style={s.sub}>
          {h.idade} anos · {h.sexo} · avaliação de {h.data ?? "—"}
          {h.versao > 1 ? ` · versão ${h.versao}` : ""}
        </Text>
        {h.proximaReavaliacao && <Text style={s.sub}>Próxima reavaliação: {h.proximaReavaliacao}</Text>}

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
              {["Protocolo", "% gordura", "Massa gorda", "Massa magra", "Peso para a meta"].map((x) => (
                <Text key={x} style={[{ width: "20%" }, s.cab]}>
                  {x}
                </Text>
              ))}
            </View>
            {r.composicao.map((l) => (
              <View key={l.protocolo} style={s.linha}>
                <Text style={{ width: "20%" }}>{l.protocolo}</Text>
                <Text style={{ width: "20%" }}>{l.percentualGordura ? `${l.percentualGordura}%` : "—"}</Text>
                <Text style={{ width: "20%" }}>{l.massaGorda ? `${l.massaGorda} kg` : "—"}</Text>
                <Text style={{ width: "20%" }}>{l.massaMagra ? `${l.massaMagra} kg` : "—"}</Text>
                <Text style={{ width: "20%" }}>{l.pesoMeta ? `${l.pesoMeta} kg` : "—"}</Text>
              </View>
            ))}
            <Text style={s.pequeno}>Protocolos diferentes dão valores diferentes; compare sempre pelo mesmo protocolo.</Text>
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
          <Text style={s.sub}>CREF {h.cref ?? "—"}</Text>
        </View>

        <View style={s.rodape} fixed>
          <Text>Documento com dados de saúde. Compartilhe só com quem você escolher.</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
