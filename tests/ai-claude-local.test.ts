// @vitest-environment node
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readEvents, type AiEvent, type AiRequest } from "../src/lib/ai/chat";
import { answer, isLocalPreview, problemFrom, statusFrom } from "../src/lib/ai/claude-local";

const input: AiRequest = { model: "claude-sonnet-5-6", effort: "medium", context: "base", messages: [{ role: "user", text: "oi" }] };
let dir: string;
/** Um "claude" de mentira no lugar do verdadeiro: nenhum teste gasta o plano. */
function fake(script: string) {
  dir = mkdtempSync(join(tmpdir(), "claude-falso-"));
  writeFileSync(join(dir, "claude"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(dir, "claude"), 0o755);
  vi.stubEnv("PATH", `${dir}:/bin:/usr/bin`);
}
async function run(signal = new AbortController().signal) {
  const seen: AiEvent[] = [];
  await readEvents(new Response(answer(input, signal)), (event) => seen.push(event));
  return seen;
}
const delta = (text: string) => JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const result = (value: object) => JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "", ...value });

afterEach(() => vi.unstubAllEnvs());

describe("Claude deste computador", () => {
  it("entrega aos poucos e termina", async () => {
    fake(`cat > "$TMPDIR/pedido.txt"; echo '${delta("Olá")}'; echo '${delta(" você")}'; echo '${result({ result: "Olá você", usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 } })}'`);
    expect(await run()).toEqual([{ type: "text", text: "Olá" }, { type: "text", text: " você" }, { type: "done", tokens: { input: 100, output: 5 } }]);
  });
  it("roda sem ferramentas e não leva chave de API nem outros segredos", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "nao-pode-ir");
    fake(`cat > /dev/null; { env; printf '%s\\n' "$@"; } > "$(dirname "$0")/visto.txt"; echo '${result({ result: "ok" })}'`);
    expect(await run()).toEqual([{ type: "text", text: "ok" }, { type: "done" }]);
    const seen = readFileSync(join(dir, "visto.txt"), "utf8");
    expect(seen).not.toContain("nao-pode-ir");
    expect(seen).toMatch(/--tools\n\n/);
    expect(seen).toContain("--strict-mcp-config");
    expect(seen).toMatch(/--effort\nmedium\n/);
  });
  it("login vencido, limite e queda viram avisos claros", async () => {
    fake(`cat > /dev/null; echo '${result({ is_error: true, result: "Failed to authenticate: this login reached its time limit" })}'`);
    expect(await run()).toMatchObject([{ type: "error", code: "login" }]);
    fake("cat > /dev/null; exit 1");
    expect(await run()).toMatchObject([{ type: "error", code: "falhou" }]);
    expect(problemFrom("You've hit your limit · resets 3pm")).toEqual({ code: "limite", message: "O limite do seu plano do Claude acabou por agora. Volta: 3pm." });
  });
  it("uma resposta por vez, e parar libera a próxima", async () => {
    fake("cat > /dev/null; exec sleep 30");
    const control = new AbortController();
    const first = answer(input, control.signal);
    expect(await run()).toMatchObject([{ type: "error", code: "ocupada" }]);
    control.abort();
    await first.cancel();
    fake(`cat > /dev/null; echo '${result({ result: "ok" })}'`);
    // Na hora, sem esperar o programa anterior fechar.
    expect(await run()).toEqual([{ type: "text", text: "ok" }, { type: "done" }]);
  });
  it("lê a situação do login", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(statusFrom('{"loggedIn":true,"subscriptionType":"pro","loginExpiresAt":"2026-12-24T03:57:00Z"}', now)).toEqual({ ready: false, problem: "login" });
    expect(statusFrom('{"loggedIn":true,"subscriptionType":"pro","loginExpiresAt":"2027-01-24T03:57:00Z"}', now)).toEqual({ ready: true });
    expect(statusFrom("nada", now)).toEqual({ ready: false, problem: "login" });
  });
});

describe("a porta só abre na prévia deste computador", () => {
  const ask = (headers: Record<string, string>, method = "POST") => isLocalPreview(new Request("http://127.0.0.1:31112/x", { method, headers }));
  const mine = { host: "127.0.0.1:31112", origin: "http://127.0.0.1:31112", "sec-fetch-site": "same-origin" };
  beforeEach(() => { vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("VIZANTU_PREVIEW", "1"); });
  it("abre para a própria página", () => expect(ask(mine)).toBe(true));
  it("fecha para outro site, para a rede e fora da prévia", () => {
    expect(ask({ ...mine, origin: "https://outro.com", "sec-fetch-site": "cross-site" })).toBe(false);
    expect(ask({ host: mine.host })).toBe(false);
    expect(ask({ ...mine, host: "10.0.0.189:31112" })).toBe(false);
    vi.stubEnv("VIZANTU_PREVIEW", "");
    expect(ask(mine)).toBe(false);
    vi.stubEnv("VIZANTU_PREVIEW", "1");
    vi.stubEnv("NODE_ENV", "production");
    expect(ask(mine)).toBe(false);
  });
});
