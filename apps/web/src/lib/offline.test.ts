import { describe, expect, it } from "vitest";
import { armazenamentoMemoria, FilaOffline } from "./offline";

const semRede = () => Promise.reject(new TypeError("Failed to fetch"));

describe("fila offline", () => {
  it("executa direto quando há conexão", async () => {
    const chamadas: unknown[][] = [];
    const fila = new FilaOffline(armazenamentoMemoria(), {
      salvar: async (...a: unknown[]) => {
        chamadas.push(a);
        return {};
      },
    });
    expect(await fila.executar("av1", "salvar", [1, 2])).toEqual({});
    expect(chamadas).toEqual([[1, 2]]);
    expect(await fila.pendentes()).toHaveLength(0);
  });

  it("guarda na fila quando a rede falha e envia na ordem ao reconectar", async () => {
    let online = false;
    const enviados: number[] = [];
    const fila = new FilaOffline(armazenamentoMemoria(), {
      salvar: async (n: number) => {
        if (!online) return semRede();
        enviados.push(n);
        return {};
      },
    });
    expect(await fila.executar("av1", "salvar", [1])).toEqual({ offline: true });
    // Mesmo com rede, o segundo entra atrás do primeiro para manter a ordem.
    online = true;
    expect(await fila.executar("av1", "salvar", [2])).toEqual({ offline: true });
    expect(await fila.pendentes("av1")).toHaveLength(2);

    const r = await fila.sincronizar();
    expect(r).toEqual({ enviados: 2, falhas: [], pendentes: 0 });
    expect(enviados).toEqual([1, 2]);
  });

  it("erro de regra sai da fila e é informado; erro de rede para e mantém o resto", async () => {
    let online = false;
    const fila = new FilaOffline(armazenamentoMemoria(), {
      salvar: async (n: number) => {
        if (!online) return semRede();
        return n === 1 ? { erro: "Avaliação assinada não pode ser alterada" } : {};
      },
    });
    await fila.executar("av1", "salvar", [1]);
    await fila.executar("av1", "salvar", [2]);

    const parado = await fila.sincronizar();
    expect(parado.pendentes).toBe(2);

    online = true;
    const r = await fila.sincronizar();
    expect(r.enviados).toBe(1);
    expect(r.falhas).toEqual([{ tipo: "salvar", erro: "Avaliação assinada não pode ser alterada" }]);
    expect(await fila.pendentes()).toHaveLength(0);
  });

  it("erro que não é de rede volta como erro sem ir para a fila", async () => {
    const fila = new FilaOffline(armazenamentoMemoria(), {
      salvar: async () => {
        throw new Error("Valor inválido");
      },
    });
    expect(await fila.executar("av1", "salvar", [])).toEqual({ erro: "Valor inválido" });
    expect(await fila.pendentes()).toHaveLength(0);
  });
});
