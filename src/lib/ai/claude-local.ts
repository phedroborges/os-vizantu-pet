// Teste do dono, só neste computador: quem responde é o Claude Code instalado
// aqui, com o login de quem usa a máquina. O sistema nunca vê a senha nem a chave.
//
// Não serve para a equipe nem para o sistema publicado: a Anthropic não deixa um
// sistema atender outras pessoas com a assinatura de alguém. Para isso, o mesmo
// pedido (AiRequest) passa a ir para a API, com chave própria.

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { buildPrompt, type AiEvent, type AiProblem, type AiRequest, type AiStatus } from "./chat";
import { INSTRUCTIONS } from "./skill";

const LIMIT_MS = 180_000;

/** O teste só existe na prévia deste computador, para páginas dela mesma. Sem
 * isso, um site aberto em outra aba poderia gastar a assinatura. */
export function isLocalPreview(request: Request): boolean {
  if (process.env.NODE_ENV !== "development" || process.env.VIZANTU_PREVIEW !== "1") return false;
  const host = request.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return request.method === "GET" || request.headers.get("origin") === `http://${host}`;
}

// Só o necessário. Uma chave de API perdida no ambiente cobraria por fora do plano.
function start(args: string[]) {
  const cwd = join(tmpdir(), "vizantu-ia");
  mkdirSync(cwd, { recursive: true });
  const { HOME = homedir(), USER = "", PATH = "" } = process.env;
  return spawn("claude", args, {
    cwd,
    env: { HOME, USER, PATH: [PATH, "/opt/homebrew/bin", "/usr/local/bin", join(HOME, ".local/bin")].join(":"), LANG: "pt_BR.UTF-8", TMPDIR: tmpdir() } as unknown as NodeJS.ProcessEnv,
    stdio: ["pipe", "pipe", "ignore"],
  });
}

export function problemFrom(text: string): { code: AiProblem; message: string } {
  if (/authenticat|log ?in|logged|oauth|401/i.test(text)) return { code: "login", message: "O login do Claude neste computador venceu." };
  if (/limit|429|quota/i.test(text)) {
    const resets = text.match(/resets?\s+(?:at\s+)?([^.|\n]{2,40})/i)?.[1];
    return { code: "limite", message: `O limite do seu plano do Claude acabou por agora.${resets ? ` Volta: ${resets.trim()}.` : ""}` };
  }
  return { code: "falhou", message: "O Claude não conseguiu responder. Tente de novo ou troque o modelo." };
}

/** Tudo o que entrou conta, inclusive o que ele já tinha guardado. */
function tokensOf(usage: Record<string, unknown> | undefined): { tokens?: { input: number; output: number } } {
  const read = (key: string) => (typeof usage?.[key] === "number" ? (usage[key] as number) : 0);
  const input = read("input_tokens") + read("cache_creation_input_tokens") + read("cache_read_input_tokens");
  return input ? { tokens: { input, output: read("output_tokens") } } : {};
}

/** Uma linha do Claude Code vira, no máximo, um aviso nosso. */
export function eventFrom(line: string, wrote: boolean): AiEvent[] {
  let item;
  try { item = JSON.parse(line); } catch { return []; }
  if (item.type === "stream_event") {
    const delta = item.event?.type === "content_block_delta" ? item.event.delta : undefined;
    return delta?.type === "text_delta" && delta.text ? [{ type: "text", text: delta.text }] : [];
  }
  if (item.type !== "result") return [];
  const result = typeof item.result === "string" ? item.result : "";
  if (item.is_error || item.subtype !== "success") return [{ type: "error", ...problemFrom(result) }];
  if (!wrote && !result) return [{ type: "error", ...problemFrom("") }];
  return [...(wrote ? [] : [{ type: "text" as const, text: result }]), { type: "done", ...tokensOf(item.usage) }];
}

let busy = false;

export function answer(input: AiRequest, signal: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let stop = () => {};
  return new ReadableStream({
    start(controller) {
      let ended = false, wrote = false;
      let release = () => {};
      const send = (event: AiEvent) => { if (!ended) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n")); };
      const end = (event?: AiEvent) => {
        if (ended) return;
        if (event) send(event);
        ended = true;
        release();
        try { controller.close(); } catch { /* quem pediu já saiu */ }
      };
      if (busy) return end({ type: "error", code: "ocupada", message: "Ainda estou terminando a resposta anterior. Espere um instante." });
      busy = true;
      // Sem ferramentas, sem arquivos e sem os ajustes pessoais da máquina: ela só escreve.
      const child = start(["-p", "--model", input.model, "--effort", input.effort, "--tools", "", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--system-prompt", INSTRUCTIONS, "--output-format", "stream-json", "--include-partial-messages", "--verbose"]);
      const timer = setTimeout(() => { end({ type: "error", code: "falhou", message: "Demorou demais e eu parei. Tente um pedido menor." }); child.kill("SIGKILL"); }, LIMIT_MS);
      // Libera assim que a resposta termina, sem esperar o programa fechar. Uma vez só:
      // depois disso a vaga já pode ser de outra pergunta.
      release = () => { release = () => {}; clearTimeout(timer); busy = false; };
      stop = () => { ended = true; release(); child.kill("SIGKILL"); };
      signal.addEventListener("abort", stop, { once: true });
      child.on("error", (error: NodeJS.ErrnoException) => {
        end(error.code === "ENOENT" ? { type: "error", code: "instalar", message: "O Claude Code não está instalado neste computador." } : { type: "error", ...problemFrom("") });
      });
      const lines = createInterface({ input: child.stdout! });
      lines.on("line", (line) => {
        for (const event of eventFrom(line, wrote)) {
          if (event.type === "text") { wrote = true; send(event); } else end(event);
        }
      });
      lines.on("close", () => end({ type: "error", ...problemFrom("") }));
      child.stdin!.on("error", () => {});
      child.stdin!.end(buildPrompt(input));
      if (signal.aborted) stop();
    },
    cancel() { stop(); },
  });
}

export function statusFrom(text: string, now: number): AiStatus {
  let data;
  try { data = JSON.parse(text); } catch { return { ready: false, problem: "login" }; }
  const expired = data.loginExpiresAt && Date.parse(data.loginExpiresAt) < now;
  return data.loggedIn && !expired ? { ready: true } : { ready: false, problem: "login" };
}

export function localStatus(): Promise<AiStatus> {
  return new Promise((resolve) => {
    const child = start(["auth", "status"]);
    let text = "";
    const timer = setTimeout(() => child.kill(), 15_000);
    child.stdout!.on("data", (chunk) => { text += chunk; });
    child.on("error", () => { clearTimeout(timer); resolve({ ready: false, problem: "instalar" }); });
    child.on("close", () => { clearTimeout(timer); resolve(statusFrom(text, Date.now())); });
  });
}
