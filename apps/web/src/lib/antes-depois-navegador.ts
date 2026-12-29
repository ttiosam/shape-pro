"use client";

import { chamada, FORMATOS, kg, molduras, quebrarLinhas, recorteDaFoto, type Caixa, type Enquadramento, type Formato, type Periodo } from "./antes-depois";

export interface FotoCarregada {
  imagem: ImageBitmap;
  enquadramento: Enquadramento;
}

export interface DadosAntesDepois {
  formato: Formato;
  comunidade: string;
  antes: FotoCarregada | null;
  depois: FotoCarregada | null;
  pesoAntes: number | null;
  pesoDepois: number | null;
  periodo: Periodo | null;
  descricao: string;
}

/** Abre a foto já girada e em tamanho que o celular aguenta. */
export async function abrirFoto(arquivo: File): Promise<ImageBitmap> {
  if (arquivo.type && !arquivo.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  let original: ImageBitmap;
  try {
    original = await createImageBitmap(arquivo);
  } catch {
    throw new Error("Não foi possível abrir esta foto. Tente uma em JPG ou PNG.");
  }
  const escala = Math.min(1, 2400 / Math.max(original.width, original.height));
  if (escala === 1) return original;
  const c = document.createElement("canvas");
  c.width = Math.round(original.width * escala);
  c.height = Math.round(original.height * escala);
  c.getContext("2d")!.drawImage(original, 0, 0, c.width, c.height);
  original.close();
  return createImageBitmap(c);
}

export interface Recursos {
  logo: HTMLImageElement;
  /** Logo da loja SHAPE, no rodapé. */
  logoShape: HTMLImageElement;
  titulo: string;
  corpo: string;
}

/** Logo e fontes da marca, prontos para o canvas. */
export async function carregarRecursos(): Promise<Recursos> {
  const estilo = getComputedStyle(document.documentElement);
  const titulo = `${estilo.getPropertyValue("--fonte-display") || "Impact"}, sans-serif`;
  const corpo = `${estilo.getPropertyValue("--fonte-corpo") || "system-ui"}, sans-serif`;
  const logo = new Image();
  logo.src = "/marca/logo-branco.png";
  const logoShape = new Image();
  logoShape.src = "/marca/shape-suplementos-branco.png";
  await Promise.all([
    logo.decode(),
    logoShape.decode(),
    ...[`400 40px ${titulo}`, `400 40px ${corpo}`, `700 40px ${corpo}`].map((f) => document.fonts.load(f, "Evolução").catch(() => undefined)),
  ]);
  return { logo, logoShape, titulo, corpo };
}

type Ctx = CanvasRenderingContext2D;

function degrade(ctx: Ctx, c: Caixa, cores: [number, string][]) {
  const g = ctx.createLinearGradient(c.x, c.y, c.x + c.largura * 0.4, c.y + c.altura);
  for (const [p, cor] of cores) g.addColorStop(p, cor);
  return g;
}

function caminho(ctx: Ctx, c: Caixa, raio: number) {
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.largura, c.altura, raio);
}

const MARINHO: [number, string][] = [[0, "#06426C"], [0.45, "#003459"], [1, "#002441"]];
const ESCURO: [number, string][] = [[0, "#002A3B"], [0.6, "#00171F"], [1, "#000F15"]];
const DESTAQUE: [number, string][] = [[0, "#52CDF8"], [0.55, "#00A7E1"], [1, "#0092C6"]];

/** Maior tamanho de fonte em que o texto cabe na largura. */
function ajustarFonte(ctx: Ctx, texto: string, fonte: (px: number) => string, px: number, largura: number) {
  for (; px > 20; px -= 2) {
    ctx.font = fonte(px);
    if (ctx.measureText(texto).width <= largura) break;
  }
  return px;
}

/** Texto com espaço extra entre as letras (o Safari ainda não tem letterSpacing no canvas). */
function larguraEspacada(ctx: Ctx, texto: string, espaco: number) {
  return [...texto].reduce((l, letra) => l + ctx.measureText(letra).width + espaco, -espaco);
}
function escreverEspacado(ctx: Ctx, texto: string, x: number, y: number, espaco: number) {
  for (const letra of texto) {
    ctx.fillText(letra, x, y);
    x += ctx.measureText(letra).width + espaco;
  }
}

/** Desenha a imagem inteira. O que aparece na prévia é exatamente o que é publicado. */
export function desenhar(canvas: HTMLCanvasElement, d: DadosAntesDepois, r: Recursos) {
  const { largura: L, altura: A } = FORMATOS[d.formato];
  if (canvas.width !== L || canvas.height !== A) {
    canvas.width = L;
    canvas.height = A;
  }
  const ctx = canvas.getContext("2d")!;
  const feed = d.formato === "feed";
  const topo = feed ? 76 : 244;
  const corpo = (px: number, peso = 700) => `${peso} ${px}px ${r.corpo}`;
  const titulo = (px: number) => `400 ${px}px ${r.titulo}`;

  // Fundo da marca, com o quadrado inclinado do card de conquista
  ctx.fillStyle = degrade(ctx, { x: 0, y: 0, largura: L, altura: A }, DESTAQUE);
  ctx.fillRect(0, 0, L, A);
  ctx.save();
  ctx.translate(L - 20, A * 0.5);
  ctx.rotate((18 * Math.PI) / 180);
  const q = { x: -430, y: -430, largura: 860, altura: 860 };
  ctx.shadowColor = "rgba(0, 23, 31, 0.35)";
  ctx.shadowBlur = 90;
  ctx.fillStyle = degrade(ctx, q, [[0, "#0089B5"], [1, "#005F85"]]);
  caminho(ctx, q, 190);
  ctx.fill();
  ctx.restore();

  // Logo e chamada
  const alturaLogo = feed ? 118 : 134;
  const larguraLogo = (alturaLogo * r.logo.naturalWidth) / r.logo.naturalHeight;
  ctx.drawImage(r.logo, 60, topo, larguraLogo, alturaLogo);
  // "APLICATIVO" acima da logo, na largura dela
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = corpo(100);
  ctx.font = corpo((100 * (larguraLogo - 9 * 2)) / larguraEspacada(ctx, "APLICATIVO", 0));
  escreverEspacado(ctx, "APLICATIVO", 60, topo - 14, 2);
  const { linha, detalhe } = chamada(d.pesoAntes, d.pesoDepois, d.periodo);
  ctx.textAlign = "right";
  ctx.fillStyle = "#00171F";
  ctx.font = corpo(34);
  const nome = quebrarLinhas(d.comunidade, (t) => ctx.measureText(t).width <= L - 120 - larguraLogo - 40, 1)[0] ?? "";
  ctx.fillText(nome, L - 60, topo + alturaLogo / 2 + 12);

  ctx.textAlign = "left";
  const textoTitulo = linha.toLocaleUpperCase("pt-BR");
  const textoDetalhe = detalhe?.toLocaleUpperCase("pt-BR") ?? "";
  if (feed) {
    // Uma linha só: "GANHEI 8 KG" branco + "EM 12 SEMANAS" escuro
    const inteiro = textoDetalhe ? `${textoTitulo} ${textoDetalhe}` : textoTitulo;
    ajustarFonte(ctx, inteiro, titulo, 96, L - 120);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(textoTitulo, 60, 292);
    ctx.fillStyle = "#00171F";
    if (textoDetalhe) ctx.fillText(textoDetalhe, 60 + ctx.measureText(`${textoTitulo} `).width, 292);
  } else {
    ajustarFonte(ctx, textoTitulo, titulo, 132, L - 120);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(textoTitulo, 60, textoDetalhe ? 530 : 580);
    ctx.fillStyle = "#00171F";
    ajustarFonte(ctx, textoDetalhe, titulo, 64, L - 120);
    ctx.fillText(textoDetalhe, 60, 608);
  }

  // Fotos
  const linhasDescricao = (() => {
    ctx.font = corpo(36, 400);
    return quebrarLinhas(d.descricao, (t) => ctx.measureText(t).width <= L - 120, 2);
  })();
  const m = molduras(d.formato, linhasDescricao.length > 0);
  for (const [lado, foto, peso] of [["antes", d.antes, d.pesoAntes], ["depois", d.depois, d.pesoDepois]] as const) {
    const c = m[lado];
    ctx.save();
    ctx.shadowColor = "rgba(0, 23, 31, 0.45)";
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = degrade(ctx, c, MARINHO);
    caminho(ctx, c, 48);
    ctx.fill();
    ctx.restore();
    if (foto) {
      const p = recorteDaFoto({ largura: foto.imagem.width, altura: foto.imagem.height }, c, foto.enquadramento);
      ctx.save();
      caminho(ctx, c, 48);
      ctx.clip();
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(foto.imagem, p.x, p.y, p.largura, p.altura, c.x, c.y, c.largura, c.altura);
      ctx.restore();
    } else {
      ctx.fillStyle = "#7FD3F0";
      ctx.textAlign = "center";
      ctx.font = corpo(34);
      ctx.fillText("Escolha a foto", c.x + c.largura / 2, c.y + c.altura / 2);
    }
    // Etiqueta: ANTES 72 KG
    const e: Caixa = { x: c.x + 24, y: c.y + c.altura - 116, largura: c.largura - 48, altura: 92 };
    ctx.save();
    ctx.shadowColor = "rgba(0, 23, 31, 0.4)";
    ctx.shadowBlur = 24;
    ctx.fillStyle = degrade(ctx, e, lado === "antes" ? ESCURO : DESTAQUE);
    caminho(ctx, e, 32);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = lado === "antes" ? "#FFFFFF" : "#00171F";
    // Palavra e peso com a mesma altura de letra, na mesma linha e no centro da etiqueta
    const palavra = lado.toUpperCase();
    ctx.textAlign = "left";
    ctx.font = titulo(42);
    const alturaLetra = ctx.measureText("E").actualBoundingBoxAscent;
    const linhaBase = Math.round(e.y + (e.altura + alturaLetra) / 2);
    const larguraPalavra = larguraEspacada(ctx, palavra, 3);
    escreverEspacado(ctx, palavra, peso === null ? e.x + (e.largura - larguraPalavra) / 2 : e.x + 36, linhaBase, 3);
    if (peso !== null) {
      ctx.font = corpo(100);
      ctx.font = corpo((100 * alturaLetra) / ctx.measureText("7").actualBoundingBoxAscent);
      ctx.textAlign = "right";
      ctx.fillText(kg(peso), e.x + e.largura - 36, linhaBase);
    }
  }

  // Descrição e rodapé
  const base = m.antes.y + m.antes.altura;
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = corpo(36, 400);
  ctx.shadowColor = "rgba(0, 23, 31, 0.45)";
  ctx.shadowBlur = 10;
  linhasDescricao.forEach((l, i) => ctx.fillText(l, 60, base + 62 + i * 46));
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  const rodape = feed ? A - 66 : 1680;
  ctx.fillStyle = "#FFFFFF";
  ctx.font = corpo(34);
  ctx.fillText("Evoluindo com o Meu Shape", 60, rodape);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = corpo(24, 400);
  ctx.fillText("Resultado individual. Varia de pessoa para pessoa.", 60, rodape + 36);
  const larguraShape = 360;
  const alturaShape = (larguraShape * r.logoShape.naturalHeight) / r.logoShape.naturalWidth;
  ctx.drawImage(r.logoShape, L - 60 - larguraShape, rodape + 36 - alturaShape, larguraShape, alturaShape);
}

export function exportar(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Não foi possível gerar a imagem."))), "image/jpeg", 0.9),
  );
}

/** Arquivo JPEG no formato pedido, sem depender da prévia. */
export async function gerarArquivo(d: DadosAntesDepois, r: Recursos): Promise<Blob> {
  const c = document.createElement("canvas");
  desenhar(c, d, r);
  return exportar(c);
}
