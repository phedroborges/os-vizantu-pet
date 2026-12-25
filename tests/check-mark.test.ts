import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "../src");
const files = (dir: string, end: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name), end) : entry.name.endsWith(end) ? [join(dir, entry.name)] : [],
  );

// Decisão do dono: um só check no sistema, o círculo verde do CompletionMark.
it("nenhuma tela desenha o próprio quadradinho de marcar", () => {
  const own = files(join(root, "components"), ".tsx").filter((file) => /<i>\s*\{?[^<]*<(Check|Tick)\b/.test(readFileSync(file, "utf8")));
  expect(own).toEqual([]);
});

it("todo botão com papel de checkbox usa o check oficial", () => {
  const missing = files(join(root, "components"), ".tsx").filter((file) => {
    const text = readFileSync(file, "utf8");
    return /role="checkbox"/.test(text) && !text.includes("CompletionMark");
  });
  expect(missing).toEqual([]);
});

it("o campo nativo de marcar também é o círculo verde", () => {
  const css = readFileSync(join(root, "styles/vizantu.css"), "utf8");
  expect(css).toMatch(/\.vz-check input\[type="checkbox"\] \{[^}]*border-radius: 50%/);
  expect(css).toMatch(/\.vz-check input\[type="checkbox"\]:checked \{[^}]*#21946b/);
});
