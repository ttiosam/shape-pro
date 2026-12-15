import { describe, expect, it } from "vitest";
import { quandoRelativo } from "./comunidade";

describe("comunidade", () => {
  it("mostra o tempo do post de forma curta", () => {
    const agora = new Date("2026-12-15T12:00:00Z");
    expect(quandoRelativo("2026-12-15T11:59:30Z", agora)).toBe("agora");
    expect(quandoRelativo("2026-12-15T11:40:00Z", agora)).toBe("há 20 min");
    expect(quandoRelativo("2026-12-15T09:00:00Z", agora)).toBe("há 3 h");
    expect(quandoRelativo("2026-12-14T12:00:00Z", agora)).toBe("há 1 dia");
  });
});
