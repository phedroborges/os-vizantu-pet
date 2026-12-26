import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcp, type McpAccess } from "../src/lib/knowledge/mcp";
import { USER_ROLES, type UserRole } from "../src/lib/types";

const { byKey, accessOf } = vi.hoisted(() => ({ byKey: vi.fn(), accessOf: vi.fn() }));
vi.mock("@/lib/knowledge/store", () => ({ connectionByKey: byKey }));
vi.mock("@/lib/knowledge/service", () => ({ connectionAccess: accessOf }));
import { GET, POST } from "../src/app/api/ia/mcp/route";

const access = {
  canSuggest: true,
  clients: vi.fn(async () => [{ id: "a", name: "Casa Caramelo" }, { id: "b", name: "Casa das Patas" }]),
  brief: vi.fn(async () => ({ title: "", sections: [], missing: [], text: "o texto da base" })),
  search: vi.fn(async () => [{ title: "Gravação", text: "Levar bateria" }]),
  suggest: vi.fn(async () => ""),
  log: vi.fn(async () => {}),
} satisfies McpAccess;
const call = (method: string, params: Record<string, unknown> = {}, on: McpAccess = access) => handleMcp({ jsonrpc: "2.0", id: 1, method, params }, new Headers(), on);
const tool = async (name: string, args: Record<string, unknown> = {}, on: McpAccess = access) => ((await call("tools/call", { name, arguments: args }, on)).body as { result: { content: { text: string }[]; isError: boolean } }).result;
beforeEach(() => vi.clearAllMocks());

describe("protocolo", () => {
  it("responde às versões anteriores pelo initialize", async () => {
    expect(await call("initialize", { protocolVersion: "2025-06-18" })).toMatchObject({ status: 200, body: { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } } });
    expect(await call("initialize", { protocolVersion: "1999-01-01" })).toMatchObject({ body: { result: { protocolVersion: "2025-11-25" } } });
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, new Headers(), access)).toEqual({ status: 202 });
  });
  it("responde à versão atual e confere os cabeçalhos", async () => {
    const version = "2026-07-28";
    const ask = (method: string, params: Record<string, unknown>, headers: Record<string, string>) => handleMcp({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": params.v ?? version } } }, new Headers(headers), access);
    const good = { "MCP-Protocol-Version": version, "Mcp-Method": "server/discover" };
    expect(await ask("server/discover", {}, good)).toMatchObject({ status: 200, body: { result: { resultType: "complete", supportedVersions: expect.arrayContaining([version]) } } });
    expect(await ask("server/discover", {}, { ...good, "Mcp-Method": "tools/list" })).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    expect(await ask("tools/call", { name: "listar_clientes" }, { ...good, "Mcp-Method": "tools/call" })).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    expect(await ask("server/discover", { v: "2030-01-01" }, good)).toMatchObject({ status: 400, body: { error: { code: -32022 } } });
    expect(await ask("nada", {}, { ...good, "Mcp-Method": "nada" })).toMatchObject({ status: 404, body: { error: { code: -32601 } } });
  });
  it("a conexão que só lê não recebe nem usa a ferramenta de sugerir", async () => {
    const reader = { ...access, canSuggest: false };
    expect(JSON.stringify(await call("tools/list", {}, reader))).not.toContain("sugerir_aprendizado\"");
    expect((await tool("sugerir_aprendizado", { texto: "algo" }, reader)).isError).toBe(true);
    expect(access.suggest).not.toHaveBeenCalled();
  });
});

describe("ferramentas", () => {
  it("prepara o conteúdo pelo nome parcial e registra o acesso", async () => {
    expect((await tool("preparar_conteudo", { cliente: "caramelo", formato: "Reels" })).content[0].text).toBe("o texto da base");
    expect(access.brief).toHaveBeenCalledWith("a", "Reels");
    expect(access.log).toHaveBeenCalledWith("leu", "Reels", "a");
  });
  it("na dúvida entre dois clientes, pergunta; de fora do acesso, não acha", async () => {
    expect((await tool("preparar_conteudo", { cliente: "casa" })).content[0].text).toContain("Qual deles?");
    expect(await tool("preparar_conteudo", { cliente: "Clínica Secreta" })).toMatchObject({ isError: true });
    expect(await tool("preparar_conteudo", {})).toMatchObject({ isError: true });
    expect(access.brief).not.toHaveBeenCalled();
  });
  it("sugere para o cliente certo e devolve a recusa em texto", async () => {
    await tool("sugerir_aprendizado", { texto: "Capa curta", cliente: "Casa Caramelo", origem: "reunião" });
    expect(access.suggest).toHaveBeenCalledWith({ text: "Capa curta", area: "cliente", projectId: "a", origin: "reunião" });
    access.suggest.mockResolvedValueOnce("Há sugestões demais.");
    expect(await tool("sugerir_aprendizado", { texto: "x" })).toMatchObject({ isError: true, content: [{ text: "Há sugestões demais." }] });
  });
});

describe("permissões por cargo e MCP completo", () => {
  const fullAccess = (role: UserRole, canWrite = true): McpAccess => ({
    ...access,
    member: { id: "u1", name: "Pessoa", role },
    canWrite,
    clientDetails: vi.fn(async () => "Detalhes do cliente"),
    team: vi.fn(async () => [{ id: "u1", name: "Pessoa", role, active: true }]),
    plans: vi.fn(async () => []),
    tasks: vi.fn(async () => [{ id: "t1", name: "V1 · Banho sem estresse", projectId: "a", projectName: "Casa Caramelo", status: "rascunho" as const, formats: ["Reels"] }]),
    task: vi.fn(async () => ({ id: "t1", name: "V1 · Banho sem estresse", projectId: "a", projectName: "Casa Caramelo", status: "rascunho" as const, formats: ["Reels"], channels: [], categories: [], description: "Roteiro", comments: [], approvals: [] })),
    createTask: vi.fn(async (input) => ({ task: { id: "t2", name: `V2 · ${input.title}`, projectId: input.projectId, projectName: "Casa Caramelo", status: "rascunho" as const, formats: [input.format ?? "Reels"] } })),
    updateTask: vi.fn(async () => ({ task: { id: "t1", name: "V1 · Banho sem estresse", projectId: "a", projectName: "Casa Caramelo", status: "revisao" as const, formats: ["Reels"] } })),
    commentTask: vi.fn(async () => ({ ok: true })),
    deleteTask: vi.fn(async () => ({ ok: true, removedName: "V1 · Banho sem estresse", projectId: "a", projectName: "Casa Caramelo" })),
  });

  const listToolNames = async (on: McpAccess) =>
    (((await call("tools/list", {}, on)).body as { result: { tools: { name: string }[] } }).result.tools).map((t) => t.name);

  it("nenhum cargo alcança contratos nem financeiro, nem chamando a ferramenta pelo nome antigo", async () => {
    for (const role of USER_ROLES.map((item) => item.value)) {
      const member = fullAccess(role);
      expect((await listToolNames(member)).filter((name) => /contrat|financ/.test(name))).toEqual([]);
      for (const name of ["resumo_contratos", "resumo_financeiro", "meu_financeiro"]) {
        expect((await call("tools/call", { name, arguments: {} }, member)).body).toMatchObject({ error: { code: -32602 } });
      }
    }
    const owner = fullAccess("dono");
    expect((await tool("quem_sou", {}, owner)).content[0].text).toContain("Contratos e financeiro: bloqueados");
    const view = ((await call("prompts/get", { name: "visao_dono", arguments: { mes: "2026-12" } }, owner)).body as { result: { messages: { content: { text: string } }[] } }).result;
    expect(view.messages[0].content.text).not.toMatch(/contrat|financ|receita/i);
  });

  it("a montagem do acesso não carrega contratos nem financeiro", () => {
    const source = readFileSync("src/lib/knowledge/service.ts", "utf8");
    expect(source).not.toMatch(/listContracts|contract-client|\/finance\//);
  });

  it("diretor criativo não apaga tarefa; dono e social media apagam", async () => {
    const dc = fullAccess("diretor_criativo");
    expect(await listToolNames(dc)).not.toContain("apagar_tarefa");
    expect((await tool("apagar_tarefa", { tarefa_id: "t1", confirmar: true }, dc)).isError).toBe(true);
    expect(dc.deleteTask).not.toHaveBeenCalled();
    expect(await listToolNames(fullAccess("dono"))).toContain("apagar_tarefa");
    expect(await listToolNames(fullAccess("social_media"))).toEqual(expect.arrayContaining(["criar_tarefa", "apagar_tarefa"]));
  });

  it("exige confirmar=true para apagar tarefa e respeita canWrite=false", async () => {
    const owner = fullAccess("dono");
    expect((await tool("apagar_tarefa", { tarefa_id: "t1", confirmar: false }, owner)).isError).toBe(true);
    expect(owner.deleteTask).not.toHaveBeenCalled();
    expect((await tool("apagar_tarefa", { tarefa_id: "t1", confirmar: true }, owner)).content[0].text).toContain("Tarefa apagada");

    const readOnly = fullAccess("dono", false);
    expect(await listToolNames(readOnly)).not.toContain("criar_tarefa");
    expect((await tool("criar_tarefa", { cliente: "Casa Caramelo", titulo: "Novo Reels" }, readOnly)).isError).toBe(true);
  });

  it("cria demanda devolvendo nome oficial e responde a prompts/list e prompts/get", async () => {
    const owner = fullAccess("dono");
    const created = await tool("criar_tarefa", { cliente: "Casa Caramelo", titulo: "Banho de filhote", formato: "Reels" }, owner);
    expect(created.isError).toBe(false);
    expect(created.content[0].text).toContain("V2 · Banho de filhote");
    expect(created.content[0].text).toContain("Casa Caramelo");

    const prompts = ((await call("prompts/list", {}, owner)).body as { result: { prompts: { name: string }[] } }).result.prompts.map((p) => p.name);
    expect(prompts).toContain("criar_conteudo");
    expect(prompts).toContain("visao_dono");
    const promptBody = ((await call("prompts/get", { name: "criar_conteudo", arguments: { cliente: "Casa Caramelo", formato: "Reels" } }, owner)).body as { result: { messages: { content: { text: string } }[] } }).result;
    expect(promptBody.messages[0].content.text).toContain("preparar_conteudo");

    const socialPrompts = ((await call("prompts/list", {}, fullAccess("social_media"))).body as { result: { prompts: { name: string }[] } }).result.prompts.map((p) => p.name);
    expect(socialPrompts).not.toContain("visao_dono");
  });
});

describe("a porta pública", () => {
  const send = (headers: Record<string, string>, body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })) => POST(new NextRequest("https://os.example/api/ia/mcp", { method: "POST", headers, body }));
  const key = { Authorization: "Bearer vz_x" };
  beforeEach(() => { byKey.mockResolvedValue({ id: "c1" }); accessOf.mockResolvedValue(access); });
  it("só abre com chave válida, e fecha quando a pessoa perde o acesso", async () => {
    expect((await send({})).status).toBe(401);
    expect(byKey).not.toHaveBeenCalled();
    expect((await send(key)).status).toBe(200);
    byKey.mockResolvedValueOnce(undefined);
    expect((await send(key)).status).toBe(401);
    accessOf.mockResolvedValueOnce(undefined);
    expect((await send(key)).status).toBe(401);
  });
  it("recusa outra origem, pedido em lote, texto quebrado, gigante e leitura por GET", async () => {
    expect((await send({ ...key, Origin: "https://mal.example" })).status).toBe(403);
    expect((await send({ ...key, Origin: "https://claude.ai" })).status).toBe(200);
    expect((await send(key, "[]")).status).toBe(400);
    expect((await send(key, "{")).status).toBe(400);
    expect((await send(key, "x".repeat(70_000))).status).toBe(413);
    expect(GET().status).toBe(405);
  });
  it("segura quem pede demais", async () => {
    byKey.mockResolvedValue({ id: "apressada" });
    const statuses = [];
    for (let i = 0; i < 61; i++) statuses.push((await send(key)).status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(60);
    expect(statuses.at(-1)).toBe(429);
  });
  it("não conta para fora o que quebrou por dentro", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    accessOf.mockRejectedValueOnce(new Error("relation members"));
    const response = await send(key);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("relation");
  });
});
