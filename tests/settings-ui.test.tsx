// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsView } from "../src/components/settings-view";
import type { CurrentUser } from "../src/lib/current-user";
import type { Learning } from "../src/lib/knowledge/model";
import { USER_ROLES, type Member, type Project, type UserRole } from "../src/lib/types";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

let root: Root, container: HTMLDivElement;
const member = (id: string, name: string, role: string): Member => ({ id, name, email: `${id}@teste.com`, role: role as UserRole, aiEnabled: false, active: true, createdAt: "", updatedAt: "" });
const me = (role: UserRole): CurrentUser => ({ id: "eu", name: "Phedro", email: "eu@teste.com", role, aiEnabled: false, active: true, accessibleProjectIds: "all", accessibleListKinds: "all" });
const project = { id: "a", name: "Casa Caramelo", client: "", status: "ativo" } as Project;
const pending: Learning = { id: "motivo:a:x", area: "cliente", projectId: "a", text: "Fazer vídeos mais curtos.", status: "pendente", source: "aprovacao", origin: "Pediu em 2 conteúdos", createdAt: "" };
const base = (canEdit: boolean) => ({ docs: [], learnings: canEdit ? [pending] : [], clients: [{ id: "a", name: "Casa Caramelo", answered: 3, total: 16 }], formats: ["Reels"], canEdit });
let canEdit = true;
const request = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (init?.method) return Response.json({ ok: true, member: member("m1", "Erika", "gestor") });
  if (url.startsWith("/api/ai-connections")) return Response.json({ connections: [], access: [] });
  return Response.json(base(canEdit));
});
const button = (label: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);
const click = async (element?: Element | null) => { expect(element).toBeTruthy(); await act(async () => (element as HTMLElement).click()); };
const sent = () => request.mock.calls.filter(([, init]) => init?.method).map(([url, init]) => [init!.method, url, init!.body ? JSON.parse(String(init!.body)) : undefined]);
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); window.scrollTo = vi.fn() as never; request.mockClear(); canEdit = true; container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const mount = (aba: string, role: UserRole = "dono", members: Member[] = [member("m1", "Erika", "diretor_criativo")]) =>
  act(async () => root.render(<SettingsView user={me(role)} start={{ aba }} request={request} people={role === "dono" ? { members: [...members, member("eu", "Phedro", "dono")], projects: [project], projectAccess: {}, listAccess: {} } : undefined} />));

describe("abas", () => {
  it("a equipe não vê Membros nem Conexões, nem pelo endereço", async () => {
    canEdit = false;
    await mount("membros", "social_media");
    expect([...container.querySelectorAll(".os-tabs button")].map((tab) => tab.textContent)).toEqual(["Meu perfil", "Base de conhecimento", "Integrações"]);
    expect(container.textContent).toContain("Seus dados");
  });
});

describe("Membros", () => {
  const row = (name: string) => [...container.querySelectorAll(".st-members.pl-entry")].find((item) => item.textContent?.includes(name));
  it("mostra o cargo real de cada pessoa", async () => {
    await mount("membros", "dono", USER_ROLES.map((role) => member(role.value, `Pessoa ${role.value}`, role.value)));
    for (const role of USER_ROLES) expect(row(`Pessoa ${role.value}`)?.children[1].textContent, role.value).toBe(role.label);
  });
  it("não deixa um cargo antigo se passar por Dono", async () => {
    await mount("membros", "dono", [member("m1", "Erika", "editor")]);
    expect(row("Erika")?.children[1].textContent).toBe("Cargo antigo");
    await click(row("Erika"));
    expect(document.querySelector(".st-dialog .pc-select")?.textContent).toContain("Cargo antigo");
  });
  it("marca o cliente no círculo e grava a lista inteira", async () => {
    await mount("membros");
    await click(row("Erika"));
    const check = () => [...document.querySelectorAll('[role="checkbox"]')].find((item) => item.textContent?.includes("Casa Caramelo"));
    expect(check()?.getAttribute("aria-checked")).toBe("false");
    await click(check());
    expect(check()?.getAttribute("aria-checked")).toBe("true");
    expect(sent()).toEqual([["PUT", "/api/members/m1/projects", { projectIds: ["a"] }]]);
  });
  it("volta atrás quando o acesso não foi gravado", async () => {
    request.mockResolvedValueOnce(Response.json({ error: "Falhou aqui." }, { status: 400 }));
    await mount("membros");
    await click(row("Erika"));
    await click([...document.querySelectorAll('[role="checkbox"]')][0]);
    expect(document.querySelector('[role="checkbox"]')?.getAttribute("aria-checked")).toBe("false");
    expect(document.querySelector('.st-dialog [role="alert"]')?.textContent).toBe("Falhou aqui.");
  });
  it("pede confirmação para tirar o acesso, e o dono não tira o próprio", async () => {
    await mount("membros");
    await click(row("Phedro"));
    expect(button("Tirar o acesso")).toBeUndefined();
    await click(button("Pronto"));
    await click(row("Erika"));
    await click(button("Tirar o acesso"));
    expect(sent()).toEqual([]);
    await click([...document.querySelectorAll(".os-confirm button")].at(-1));
    expect(sent()).toEqual([["PATCH", "/api/members/m1", { active: false }]]);
  });
});

describe("Base", () => {
  it("o dono aprova a sugestão com um clique", async () => {
    await mount("conhecimento");
    expect(container.textContent).toContain("Pediu em 2 conteúdos");
    await click(button("Aprovar"));
    expect(sent()).toEqual([["PATCH", "/api/knowledge/learnings/motivo%3Aa%3Ax", { status: "valendo" }]]);
  });
  it("a equipe sugere, e não aprova nem escreve documento", async () => {
    canEdit = false;
    await mount("conhecimento", "social_media");
    expect(button("Sugerir algo")).toBeTruthy();
    for (const label of ["Aprovar", "Escrever", "Ensinar algo"]) expect(button(label), label).toBeUndefined();
  });
});

it("sem nenhuma IA ligada, Conexões explica e oferece ligar", async () => {
  await mount("ias");
  expect(container.textContent).toContain("Nenhuma IA ligada");
  await click(button("Ligar uma IA"));
  await click(button("Criar chave"));
  expect(document.querySelector('.st-dialog [role="alert"]')?.textContent).toContain("Escolha quem vai usar");
  expect(sent()).toEqual([]);
});
