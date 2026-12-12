/**
 * Fila offline da sessão de avaliação.
 *
 * Cada alteração (salvar teste, anamnese, postural, foto...) é tentada no
 * servidor. Sem conexão, vai para uma fila guardada no aparelho (IndexedDB) e
 * é enviada na ordem quando a conexão volta. Erros de regra (avaliação já
 * assinada, valor fora da faixa sem confirmação, trava de segurança) não são
 * repetidos: saem da fila e aparecem para o profissional.
 */

export interface ItemFila {
  id?: number;
  avaliacaoId: string;
  tipo: string;
  args: unknown[];
  criadoEm: number;
}

export interface Armazenamento {
  listar(): Promise<ItemFila[]>;
  adicionar(item: ItemFila): Promise<number>;
  remover(id: number): Promise<void>;
}

export type Retorno = { erro?: string } & Record<string, unknown>;
export type Executor = (...args: never[]) => Promise<Retorno>;

/** Erro de rede (sem conexão, servidor fora do ar) e não erro de regra. */
export function ehErroDeRede(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return e instanceof TypeError || /fetch|network|rede|conex|load failed/i.test(msg);
}

export interface ResultadoSync {
  enviados: number;
  falhas: { tipo: string; erro: string }[];
  pendentes: number;
}

export class FilaOffline {
  private sincronizando = false;

  constructor(
    private readonly armazenamento: Armazenamento,
    private readonly executores: Record<string, Executor>,
  ) {}

  /** Tenta no servidor; sem conexão, guarda na fila. */
  async executar(avaliacaoId: string, tipo: string, args: unknown[]): Promise<Retorno & { offline?: boolean }> {
    const exec = this.executores[tipo];
    if (!exec) throw new Error(`Ação desconhecida: ${tipo}`);
    // Se já há itens na fila, o novo entra atrás deles para manter a ordem.
    const pendentes = await this.pendentes(avaliacaoId);
    if (pendentes.length === 0 && (typeof navigator === "undefined" || navigator.onLine !== false)) {
      try {
        return await (exec as (...a: unknown[]) => Promise<Retorno>)(...args);
      } catch (e) {
        if (!ehErroDeRede(e)) return { erro: (e as Error).message };
      }
    }
    await this.armazenamento.adicionar({ avaliacaoId, tipo, args, criadoEm: Date.now() });
    return { offline: true };
  }

  async pendentes(avaliacaoId?: string): Promise<ItemFila[]> {
    const todos = await this.armazenamento.listar();
    return todos
      .filter((i) => !avaliacaoId || i.avaliacaoId === avaliacaoId)
      .sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  }

  /** Envia a fila na ordem. Para no primeiro erro de rede. */
  async sincronizar(): Promise<ResultadoSync> {
    const r: ResultadoSync = { enviados: 0, falhas: [], pendentes: 0 };
    if (this.sincronizando) return { ...r, pendentes: (await this.pendentes()).length };
    this.sincronizando = true;
    try {
      const itens = await this.pendentes();
      for (let i = 0; i < itens.length; i++) {
        const item = itens[i]!;
        const exec = this.executores[item.tipo];
        try {
          const ret = exec ? await (exec as (...a: unknown[]) => Promise<Retorno>)(...item.args) : { erro: `Ação desconhecida: ${item.tipo}` };
          if (ret.erro) r.falhas.push({ tipo: item.tipo, erro: ret.erro });
          else r.enviados += 1;
        } catch (e) {
          if (ehErroDeRede(e)) {
            r.pendentes = itens.length - i;
            return r;
          }
          r.falhas.push({ tipo: item.tipo, erro: (e as Error).message });
        }
        await this.armazenamento.remover(item.id!);
      }
      return r;
    } finally {
      this.sincronizando = false;
    }
  }
}

/** Armazenamento em memória (testes). */
export function armazenamentoMemoria(): Armazenamento {
  const itens = new Map<number, ItemFila>();
  let seq = 0;
  return {
    async listar() {
      return [...itens.values()];
    },
    async adicionar(item) {
      seq += 1;
      itens.set(seq, { ...item, id: seq });
      return seq;
    },
    async remover(id) {
      itens.delete(id);
    },
  };
}

/** Armazenamento em IndexedDB (aparelho). Guarda também arquivos (Blob) das fotos. */
export function armazenamentoIndexedDB(nomeBanco = "shape-pro-offline"): Armazenamento {
  const abrir = () =>
    new Promise<IDBDatabase>((ok, falha) => {
      const req = indexedDB.open(nomeBanco, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("fila")) {
          req.result.createObjectStore("fila", { keyPath: "id", autoIncrement: true });
        }
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
  const transacao = async <T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await abrir();
    try {
      return await new Promise<T>((ok, falha) => {
        const req = fn(db.transaction("fila", modo).objectStore("fila"));
        req.onsuccess = () => ok(req.result);
        req.onerror = () => falha(req.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    listar: () => transacao("readonly", (s) => s.getAll() as IDBRequest<ItemFila[]>),
    adicionar: (item) => transacao("readwrite", (s) => s.add(item) as IDBRequest<number>),
    remover: async (id) => {
      await transacao("readwrite", (s) => s.delete(id));
    },
  };
}
