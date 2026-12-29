import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const raiz = fileURLToPath(new URL("..", import.meta.url));

/** Formulários com um campo chamado "id" e um botão de envio com name. */
function formulariosComDefeito(codigo: string): string[] {
  return (codigo.match(/<form\b[\s\S]*?<\/form>/g) ?? []).filter(
    (f) => /<(input|select|textarea)\b[^>]*\bname="id"/.test(f) && /<button\b[^>]*\bname=/.test(f),
  );
}

// Um campo name="id" encobre form.id, e o React então perde o name/value do botão clicado.
it("nenhum formulário mistura campo name=\"id\" com botão que envia valor", () => {
  expect(formulariosComDefeito('<form><input name="id" /><button name="status" value="x">X</button></form>')).toHaveLength(1);
  const arquivos = readdirSync(raiz, { recursive: true, encoding: "utf8" }).filter((a) => a.endsWith(".tsx"));
  expect(arquivos.length).toBeGreaterThan(50);
  expect(arquivos.filter((a) => formulariosComDefeito(readFileSync(join(raiz, a), "utf8")).length > 0)).toEqual([]);
});
