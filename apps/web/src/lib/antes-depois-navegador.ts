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
  /** Resultado de um cliente, publicado pelo admin: o título vai em terceira pessoa. */
  deCliente?: boolean;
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

function caminho(ctx: Ctx, c: Caixa, raio: number | number[]) {
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.largura, c.altura, raio);
}

/** Maior tamanho de fonte em que o texto cabe na largura. */
function ajustarFonte(ctx: Ctx, texto: string, fonte: (px: number) => string, px: number, largura: number) {
  for (; px > 20; px -= 2) {
    ctx.font = fonte(px);
    if (ctx.measureText(texto).width <= largura) break;
  }
  return px;
}

/** Texto com espaço extra entre as letras (o Safari ainda não tem letterSpacing no canvas). */
function escreverEspacado(ctx: Ctx, texto: string, x: number, y: number, espaco: number) {
  for (const letra of texto) {
    ctx.fillText(letra, x, y);
    x += ctx.measureText(letra).width + espaco;
  }
}

/** Texto dando a volta completa; o primeiro trecho, até o ponto, fica centrado no alto. */
function escreverEmCirculo(ctx: Ctx, texto: string, x: number, y: number, raio: number) {
  const letras = [...texto];
  const larguras = letras.map((l) => ctx.measureText(l).width);
  const sobra = (2 * Math.PI * raio - larguras.reduce((a, b) => a + b, 0)) / letras.length;
  const trecho = texto.indexOf(" •");
  let volta = -larguras.slice(0, trecho).reduce((a, b) => a + b + sobra, -sobra) / 2;
  ctx.textAlign = "center";
  letras.forEach((letra, i) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((volta + larguras[i]! / 2) / raio);
    ctx.fillText(letra, 0, -raio);
    ctx.restore();
    volta += larguras[i]! + sobra;
  });
}

/** Azul da marca. `altura` é a da arte; fora dela a cor das pontas continua, sem emenda. */
function pintarFundo(ctx: Ctx, L: number, altura: number, topo = 0) {
  const fundo = ctx.createLinearGradient(0, topo, L * 0.3, topo + altura);
  fundo.addColorStop(0, "#12B2EA");
  fundo.addColorStop(1, "#0083B4");
  ctx.fillStyle = fundo;
  ctx.fillRect(0, 0, L, ctx.canvas.height);
}

/** Imagem já publicada (feed) no tamanho dos Stories: o mesmo fundo completa em cima e embaixo. */
export async function paraStories(publicada: Blob): Promise<Blob> {
  const arte = await createImageBitmap(publicada);
  const c = document.createElement("canvas");
  c.width = FORMATOS.stories.largura;
  c.height = FORMATOS.stories.altura;
  const ctx = c.getContext("2d")!;
  const altura = Math.round((arte.height * c.width) / arte.width);
  const topo = Math.round((c.height - altura) / 2);
  pintarFundo(ctx, c.width, altura, topo);
  ctx.drawImage(arte, 0, topo, c.width, altura);
  arte.close();
  return exportar(c);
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
  const margem = 60;
  const corpo = (px: number, peso = 700) => `${peso} ${px}px ${r.corpo}`;
  const titulo = (px: number) => `400 ${px}px ${r.titulo}`;
  ctx.textBaseline = "alphabetic";

  // Fundo limpo: só o azul da marca, escurecendo de leve
  pintarFundo(ctx, L, A);

  // Selo à direita: logo com "APP OFICIAL" em volta
  const raioSelo = 98;
  const seloX = L - margem - raioSelo;
  const seloY = feed ? 150 : 362;
  const larguraLogo = raioSelo * 1.17;
  const alturaLogo = (larguraLogo * r.logo.naturalHeight) / r.logo.naturalWidth;
  ctx.drawImage(r.logo, seloX - larguraLogo / 2, seloY - alturaLogo / 2, larguraLogo, alturaLogo);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = corpo(23);
  escreverEmCirculo(ctx, "APP OFICIAL • APP OFICIAL • ", seloX, seloY, raioSelo * 0.83);

  // Resultado à esquerda, com uma linha de apoio
  const { linha, detalhe } = chamada(d.pesoAntes, d.pesoDepois, d.periodo, d.deCliente);
  const larguraTexto = L - margem * 2 - raioSelo * 2 - 40;
  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ajustarFonte(ctx, linha.toLocaleUpperCase("pt-BR"), titulo, 116, larguraTexto);
  ctx.fillText(linha.toLocaleUpperCase("pt-BR"), margem, seloY + 24);
  ctx.fillStyle = "#00171F";
  ctx.font = corpo(36);
  const apoio = detalhe ? `${detalhe} · ${d.comunidade}` : d.comunidade;
  ctx.fillText(quebrarLinhas(apoio[0]!.toLocaleUpperCase("pt-BR") + apoio.slice(1), (t) => ctx.measureText(t).width <= larguraTexto, 1)[0] ?? "", margem, seloY + 84);

  // Fotos: um painel só, com um fio de respiro no meio
  const m = molduras(d.formato);
  for (const [lado, foto, peso] of [["antes", d.antes, d.pesoAntes], ["depois", d.depois, d.pesoDepois]] as const) {
    const c = m[lado];
    const cantos = lado === "antes" ? [44, 8, 8, 44] : [8, 44, 44, 8];
    ctx.save();
    caminho(ctx, c, cantos);
    ctx.clip();
    ctx.fillStyle = "rgba(0, 23, 31, 0.28)";
    ctx.fillRect(c.x, c.y, c.largura, c.altura);
    if (foto) {
      const p = recorteDaFoto({ largura: foto.imagem.width, altura: foto.imagem.height }, c, foto.enquadramento);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(foto.imagem, p.x, p.y, p.largura, p.altura, c.x, c.y, c.largura, c.altura);
    } else {
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.font = corpo(32, 400);
      ctx.fillText("Escolha a foto", c.x + c.largura / 2, c.y + c.altura / 2);
    }
    // Sombra suave embaixo, para o texto ler bem em qualquer foto
    const base = c.y + c.altura;
    const sombra = ctx.createLinearGradient(0, base - 280, 0, base);
    sombra.addColorStop(0, "rgba(0, 23, 31, 0)");
    sombra.addColorStop(1, "rgba(0, 23, 31, 0.78)");
    ctx.fillStyle = sombra;
    ctx.fillRect(c.x, base - 280, c.largura, 280);
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.font = corpo(26);
    escreverEspacado(ctx, lado.toUpperCase(), c.x + 36, base - (peso === null ? 40 : 104), 4);
    if (peso !== null) {
      ctx.font = corpo(60);
      ctx.fillText(kg(peso), c.x + 34, base - 40);
    }
    ctx.restore();
  }

  // Rodapé: descrição à esquerda e logo da SHAPE; sem descrição, a logo fica no centro
  const rodape = m.antes.y + m.antes.altura + (feed ? 80 : 84);
  const larguraShape = 330;
  const alturaShape = (larguraShape * r.logoShape.naturalHeight) / r.logoShape.naturalWidth;
  ctx.font = corpo(32, 400);
  const linhas = quebrarLinhas(d.descricao, (t) => ctx.measureText(t).width <= L - margem * 2 - larguraShape - 50, 2);
  ctx.drawImage(r.logoShape, linhas.length ? L - margem - larguraShape : (L - larguraShape) / 2, rodape - alturaShape / 2, larguraShape, alturaShape);
  ctx.fillStyle = "#FFFFFF";
  linhas.forEach((l, i) => ctx.fillText(l, margem, rodape + 11 + (i - (linhas.length - 1) / 2) * 42));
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
