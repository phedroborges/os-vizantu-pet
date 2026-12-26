// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todayIso } from "../src/lib/dates";
import { ClientDashboard, type DashboardItem } from "../src/components/client-dashboard";

vi.mock("../src/lib/confetti", () => ({ burst: vi.fn() }));
const creative: DashboardItem = {
  id: "creative-1", name: "Criativo de teste", status: "para_aprovacao", materialLink: "https://example.com/creative",
  approvalStatus: "pending", reviewVersion: 100, updatedAt: "2026-09-08T12:00:00Z", dueDate: null,
  captacaoLabel: null, formatLabel: "Carrossel", channelLabel: null, categoryLabel: null, reference: null, description: "Texto do conteúdo",
};
let container: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn();
function button(name: string) {
  return Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.trim() === name);
}
async function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}
async function mount(item = creative) {
  await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[item]} events={[]} initialScore={null} />));
  await click(container.querySelector(".cd-sequence-item"));
}
// A resposta só sai depois do tempo de desfazer.
const send = () => act(async () => vi.advanceTimersByTimeAsync(8_000));
const decisions = () => fetchMock.mock.calls.filter(([url]) => url === "/api/c/approve").map(([, init]) => JSON.parse(init.body));
async function typeReason(value: string) {
  const input = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  localStorage.setItem("vizantu-client-reviewer-name", "Maria");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("aprovação de criativo no portal", () => {
  it("libera a fase 2 com o material e envia a versão revisada", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status: "approved", reviewVersion: 100, taskStatus: "aprovado" }) });
    await mount();
    expect(container.querySelector(".cd-material a")?.getAttribute("href")).toBe(creative.materialLink);
    await click(button("Aprovar material"));
    expect(decisions()).toEqual([]);
    await send();
    expect(decisions()[0]).toEqual({ taskId: creative.id, reviewerName: "Maria", status: "approved", comment: "", reviewVersion: 100 });
    expect(container.querySelector(".cd-decision-closed")?.textContent).toContain("Aprovado");
  });

  it.each([{ ...creative, materialLink: null }, { ...creative, status: "em_criacao" }])("bloqueia uma criação sem as duas condições", async (item) => {
    await mount(item);
    expect(button("Aprovar material")).toBeUndefined();
    expect(container.textContent).toContain("O material será liberado");
  });

  it.each([
    ["Reprovar", "Confirmar reprovação", "rejected", "problema"],
    ["Pedir ajuste", "Enviar ajuste", "changes_requested", "ajuste"],
  ])("exige motivo para %s", async (action, confirmation, status, taskStatus) => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status, reviewVersion: 100, taskStatus }) });
    await mount();
    await click(button(action));
    expect(button(confirmation)?.disabled).toBe(true);
    await typeReason("Trocar a imagem da campanha.");
    expect(button(confirmation)?.disabled).toBe(false);
    await click(button(confirmation));
    await send();
    expect(decisions()[0]).toMatchObject({ status, comment: "Trocar a imagem da campanha.", reviewVersion: 100 });
  });

  it("aprova com comentário opcional e deixa voltar de um pedido de ajuste", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status: "approved", reviewVersion: 100, taskStatus: "aprovado" }) });
    await mount();
    await click(button("Pedir ajuste"));
    expect(button("Aprovar material")).toBeUndefined();
    await click(button("Voltar"));
    await click(button("Aprovar com um comentário"));
    await typeReason("Ficou ótimo.");
    await click(button("Aprovar material"));
    await send();
    expect(decisions()[0]).toMatchObject({ status: "approved", comment: "Ficou ótimo." });
  });

  it("mantém o resumo com o dia do prazo na lista e no calendário", async () => {
    vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[{ ...creative, approvalDeadline: "2026-12-30T15:00:00Z" }]} approvalAutoRelease events={[]} initialScore={null} />));
    const tabs = [...container.querySelectorAll('nav[aria-label="Visões do cliente"] button')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Lista", "Calendário"]);
    for (const tab of tabs) {
      await click(tab);
      const summary = container.querySelector('[aria-label="Resumo"]')?.textContent;
      expect(summary).toContain("Você tem até quarta, 30 de dezembro");
      expect(summary).toContain("Faltam 7 dias");
      expect(summary).toContain("Os materiais da campanha chegaram");
      expect(summary).toContain("1 carrossel");
    }
  });

  it("mostra a falha da API e mantém a decisão disponível para tentar novamente", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: "Este conteúdo mudou de rodada." }) });
    await mount();
    await click(button("Aprovar material"));
    await send();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Este conteúdo mudou de rodada.");
    expect(button("Aprovar material")?.disabled).toBe(false);
  });

  it("atualiza o portal aberto quando a criação é liberada", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ items: [creative] }) });
    await mount({ ...creative, approvalStatus: "approved", reviewVersion: 1, status: "pronto_para_criacao", materialLink: null });
    expect(button("Aprovar material")).toBeUndefined();
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(button("Aprovar material")?.disabled).toBe(false);
  });
});


describe("resposta no celular", () => {
  const other = { ...creative, id: "creative-2", name: "Segundo criativo", dueDate: "2026-12-30" };
  const first = { ...creative, dueDate: "2026-12-29" };
  const render = (props = {}) => act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[first, other]} events={[]} initialScore={null} {...props} />));
  const ok = (status = "approved") => fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status, reviewVersion: 100, taskStatus: "aprovado" }) });
  const title = () => container.querySelector(".cd-content-review-modal h3")?.textContent;

  it("desfaz antes de enviar, sem chegar nada na equipe", async () => {
    ok(); await render();
    await click(container.querySelector(".cd-sequence-item"));
    await click(button("Aprovar material"));
    expect(container.querySelector(".cd-decided")?.textContent).toContain("Aprovado");
    await click(button("Desfazer"));
    expect(button("Aprovar material")).toBeTruthy();
    await send();
    expect(decisions()).toEqual([]);
  });
  it("fechar a página ou responder outro envia a resposta segurada", async () => {
    ok(); await render();
    await click(container.querySelector(".cd-sequence-item"));
    await click(button("Aprovar material"));
    await click(button("Próximo para revisar"));
    expect(title()).toBe("Segundo criativo");
    expect(container.querySelector(".cd-toast")?.textContent).toContain("Desfazer");
    await click(button("Aprovar material"));
    expect(decisions().map((d) => d.taskId)).toEqual(["creative-1"]);
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    expect(decisions().map((d) => d.taskId)).toEqual(["creative-1", "creative-2"]);
    await send();
    expect(decisions()).toHaveLength(2);
  });
  it("motivo pronto já basta, e o texto escrito vai junto", async () => {
    ok("changes_requested"); await render();
    await click(container.querySelector(".cd-sequence-item"));
    await click(button("Pedir ajuste"));
    expect(button("Enviar ajuste")?.disabled).toBe(true);
    await click(button("Trocar a imagem"));
    expect(button("Enviar ajuste")?.disabled).toBe(false);
    await click(button("Cores ou logo"));
    await typeReason("usar a foto da loja");
    await click(button("Enviar ajuste"));
    await send();
    expect(decisions()[0].comment).toBe("Trocar a imagem, Cores ou logo: usar a foto da loja");
  });
  it("passa de um conteúdo para o outro e volta para todos", async () => {
    await render();
    await click(container.querySelector(".cd-sequence-item"));
    expect(container.querySelector(".cd-viewer-nav")?.textContent).toBe("1 de 2");
    await click(container.querySelector('[aria-label="Próximo conteúdo"]'));
    expect(title()).toBe("Segundo criativo");
    await click(button("Ver todos"));
    expect(title()).toBeUndefined();
  });
  it("o voltar do aparelho fecha o conteúdo e continua no painel", async () => {
    const push = vi.spyOn(window.history, "pushState");
    await mount();
    expect(container.querySelector(".cd-content-review-modal")).toBeTruthy();
    expect(push).toHaveBeenCalledOnce();
    await act(async () => { window.history.replaceState(null, ""); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(container.querySelector(".cd-content-review-modal")).toBeNull();
    expect(container.querySelector(".cd-sequence-item")).toBeTruthy();
    push.mockRestore();
  });

  it("quem já se apresentou escolhe o nome; gente nova escreve uma vez", async () => {
    localStorage.clear(); ok();
    await render({ initialReviewers: ["João", "Maria"] });
    // A chegada fica livre: o nome só é pedido ao abrir o primeiro conteúdo.
    expect(container.querySelector(".cd-identify-modal")).toBeNull();
    await click(button("Começar a aprovar"));
    expect(container.querySelector(".cd-identify-modal h3")?.textContent).toBe("Quem é você?");
    // Desistir de dizer o nome volta para a chegada, sem deixar o conteúdo aberto.
    await click(container.querySelector(".cd-identify-modal .cd-close"));
    expect(container.querySelector(".cd-approval-modal")).toBeNull();
    await click(button("Começar a aprovar"));
    await click([...container.querySelectorAll(".cd-people button")].find((b) => b.textContent?.includes("João")));
    expect(container.querySelector(".cd-identify-modal")).toBeNull();
    expect(container.querySelector(".cd-content-review-modal")).toBeTruthy();
    expect(localStorage.getItem("vizantu-client-reviewer-name")).toBe("João");
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/c/reviewers")).toBe(false);
    await click(container.querySelector(".cd-who"));
    await click([...container.querySelectorAll(".cd-people button")].at(-1));
    const input = container.querySelector<HTMLInputElement>(".cd-reviewer-field input")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "  Ana   Paula "); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await click(button("Continuar"));
    expect(fetchMock.mock.calls.find(([url]) => url === "/api/c/reviewers")?.[1].body).toBe('{"name":"Ana Paula"}');
    expect(container.querySelector(".cd-who")?.textContent).toContain("Ana Paula");
  });
  it("toca o vídeo no portal e usa o player do Google se o aparelho não souber tocar", async () => {
    const file = { id: "v1", name: "FINAL.mp4", kind: "video", src: "https://drive.google.com/file/d/v1/preview", poster: "https://drive.google.com/thumbnail?id=v1" };
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ files: [file] }) });
    await render();
    await click(container.querySelector(".cd-sequence-item"));
    const video = container.querySelector(".cd-material video")!;
    expect(video.getAttribute("src")).toBe("/api/c/material/video?taskId=creative-1&id=v1");
    expect(container.querySelector(".cd-video img")?.getAttribute("src")).toBe(file.poster);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    await click(container.querySelector('[aria-label="Assistir ao vídeo"]'));
    expect(play).toHaveBeenCalledOnce();
    expect(video.hasAttribute("controls")).toBe(true);
    expect(container.querySelector(".cd-video button")).toBeNull();
    await act(async () => { video.dispatchEvent(new Event("error")); });
    expect(container.querySelector(".cd-material iframe")?.getAttribute("src")).toBe(file.src);
  });
  it("mostra a arte da pasta e volta para o botão quando não dá para ler", async () => {
    const file = { id: "a1", name: "1.png", kind: "image", src: "https://drive.google.com/thumbnail?id=a1" };
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ files: [file] }) });
    await render();
    await click(container.querySelector(".cd-sequence-item"));
    const image = container.querySelector(".cd-material img")!;
    expect(image.getAttribute("src")).toBe(file.src);
    await act(async () => { image.dispatchEvent(new Event("error")); });
    expect(container.querySelector(".cd-material-link")?.textContent).toContain("Abrir material para revisar");
  });
});

describe("pacotes no painel do cliente", () => {
  it("separa pacotes, mostra a ordem de publicação e abre o conteúdo correto", async () => {
    const items: DashboardItem[] = [
      { ...creative, id: "late", name: "Vídeo posterior", dueDate: "2026-10-20", clientPackageId: "c2", clientPackageLabel: "2ª Captação", clientPackageKind: "capture", clientPackageOrder: 1 },
      { ...creative, id: "early", name: "Vídeo inicial", dueDate: "2026-10-05", clientPackageId: "c1", clientPackageLabel: "1ª Captação", clientPackageKind: "capture", clientPackageOrder: 0 },
      { ...creative, id: "middle", name: "Vídeo seguinte", dueDate: "2026-10-08", clientPackageId: "c1", clientPackageLabel: "1ª Captação", clientPackageKind: "capture", clientPackageOrder: 0 },
    ];
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={items} events={[]} initialScore={null} />));
    const groups = container.querySelectorAll(".cd-package-list .cd-group");
    expect(groups).toHaveLength(2);
    expect(groups[0].querySelector("h2")?.textContent).toBe("1ª Captação");
    expect([...groups[0].querySelectorAll(".cd-group-item-name")].map((node) => node.textContent)).toEqual(["Vídeo inicial", "Vídeo seguinte"]);
    expect(groups[1].querySelector("h2")?.textContent).toBe("2ª Captação");
    await click(groups[1].querySelector(".cd-sequence-item"));
    expect(container.querySelector(".cd-modal")?.textContent || container.textContent).toContain("Vídeo posterior");
  });

  it("retira conteúdo em Problema da fila de aprovação", async () => {
    const problem = { ...creative, id: "problem", name: "Conteúdo bloqueado", status: "problema", approvalStatus: "pending" as const };
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[problem]} initialItemId={problem.id} events={[]} initialScore={null} />));
    expect(container.querySelector(".cd-sequence-item")).toBeNull();
    expect(container.querySelector(".cd-approval-modal")).toBeNull();
    expect(container.textContent).toContain("Nenhum conteúdo aguardando revisão");
  });

  it("mostra o estado liberado no cartão, sem a etiqueta pendente", async () => {
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[{ ...creative, status: "em_criacao", materialLink: null, reviewVersion: 1, approvalStatus: "pending" }]} events={[]} initialScore={null} />));
    expect(container.querySelector(".pl-steps li")?.textContent).toBe("TextoLiberado");
    expect(container.querySelectorAll(".pl-steps li")[1]?.textContent).toBe("MaterialEm produção");
  });
});

describe("histórico de ajustes no portal", () => {
  const pedido = { id: "e1", stage: "copy" as const, round: 1, action: "changes_requested" as const, reviewerName: "Richard", comment: "Trocar Boteco por Buteco", at: "2026-10-03T04:47:17.000Z" };
  const texto: DashboardItem = { ...creative, id: "texto-1", name: "Convite para o Buteco", materialLink: null, reviewVersion: 1, description: "Convite para o Buteco" };

  // O ajuste era simples e o conteúdo seguiu direto para a criação: o cliente
  // precisa ver que pediu, que foi feito e o que mudou.
  it("mostra o pedido, que foi aplicado e o que mudou no texto", async () => {
    await mount({
      ...texto, status: "pronto_para_criacao", approvalStatus: "changes_requested",
      history: [{ ...pedido, outcome: "applied", resolvedAt: "2026-10-05T15:01:42.000Z", textBefore: "Convite para o Boteco", textAfter: "Convite para o Buteco" }],
    });
    expect(container.querySelector(".pl-steps li")?.textContent).toBe("TextoAjuste aplicado");
    const history = container.querySelector(".cd-history")!;
    expect(history.textContent).toContain("Richard pediu ajuste no texto");
    expect(history.querySelector("blockquote")?.textContent).toBe("Trocar Boteco por Buteco");
    expect(history.textContent).toContain("Ajuste aplicado pela equipe em 05 de out");
    expect(history.querySelector(".cd-history__diff del")?.textContent).toBe("Boteco");
    expect(history.querySelector(".cd-history__diff ins")?.textContent).toBe("Buteco");
    expect(container.querySelector(".cd-decision-closed")?.textContent).toContain("Ajuste aplicado");
  });

  it("avisa que é uma nova versão quando o texto volta para aprovar", async () => {
    await mount({ ...texto, status: "aprovacao_copy", approvalStatus: "pending", reviewVersion: 2, history: [{ ...pedido, outcome: "resent", resolvedAt: "2026-10-05T15:01:42.000Z" }] });
    expect(container.querySelector(".pl-steps li")?.textContent).toBe("TextoNova versão para você");
    expect(container.querySelector(".cd-history")?.textContent).toContain("Enviamos uma nova versão para você revisar");
    expect(button("Aprovar texto")).toBeTruthy();
  });

  it("não mostra histórico em conteúdo que nunca teve pedido", async () => {
    await mount(texto);
    expect(container.querySelector(".cd-history")).toBeNull();
  });
});

describe("link direto para um conteúdo", () => {
  // O aviso no WhatsApp leva ?item=<id>: o cliente cai no conteúdo certo, já
  // com os botões de resposta, sem procurar na lista.
  it("abre o conteúdo do link sem o cliente clicar em nada", async () => {
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[creative]} initialItemId={creative.id} events={[]} initialScore={null} />));
    expect(container.querySelector(".cd-approval-modal h3")?.textContent).toBe(creative.name);
    expect(button("Aprovar material")).toBeTruthy();
  });

  it("ignora um link para conteúdo que não existe mais", async () => {
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[creative]} initialItemId="outro-id" events={[]} initialScore={null} />));
    expect(container.querySelector(".cd-approval-modal")).toBeNull();
  });
});

describe("seções do conteúdo no portal", () => {
  const comSecoes: DashboardItem = {
    ...creative, id: "secoes-1", name: "Conteúdo com seções", status: "aprovacao_copy", materialLink: null, reviewVersion: 1,
    description: "**Direcionamento**\nMostrar por que o Buteco é diferente.\n\n**Roteiro**\nCena 1: abre no palco.\n\n**Legenda**\nVem pro Buteco!",
  };
  const cartao = (nome: string) => Array.from(container.querySelectorAll(".cd-section-card")).find((card) => card.querySelector("strong")?.textContent === nome);
  const ativo = () => container.querySelector(".cd-section-card.is-active strong")?.textContent;

  // A ideia vem antes do texto: o cliente lê o direcionamento e só então
  // encontra a aprovação, na seção do conteúdo.
  it("começa no direcionamento e leva a aprovação para o conteúdo", async () => {
    await mount(comSecoes);
    expect(ativo()).toBe("Direcionamento");
    expect(container.querySelector(".cd-item-description")?.textContent).toContain("Mostrar por que o Buteco é diferente.");
    expect(container.querySelector(".cd-item-description")?.textContent).not.toContain("Vem pro Buteco!");
    expect(button("Aprovar texto")).toBeUndefined();

    await click(container.querySelector(".cd-next-section"));
    expect(ativo()).toBe("Texto");
    expect(container.querySelector(".cd-item-description")?.textContent).toContain("Vem pro Buteco!");
    expect(button("Aprovar texto")).toBeTruthy();
    // "Essa eu já fiz, agora falta essa."
    expect(cartao("Direcionamento")?.querySelector(".cd-pill")?.textContent).toBe("Lido");
    expect(cartao("Texto")?.querySelector(".cd-pill")?.textContent).toBe("Para revisar");
    expect(cartao("Material")?.querySelector(".cd-pill")?.textContent).toBe("Após o texto");
    expect(cartao("Publicado")?.querySelector(".cd-pill")?.textContent).toBe("Ainda não");
  });

  it("abre direto no criativo quando é ele que espera resposta", async () => {
    await mount({ ...comSecoes, status: "para_aprovacao", reviewVersion: 100, materialLink: "https://drive.google.com/drive/folders/abc" });
    expect(ativo()).toBe("Material");
    expect(cartao("Texto")?.querySelector(".cd-pill")?.textContent).toBe("Aprovado");
    expect(container.querySelector(".cd-material a")?.getAttribute("href")).toBe("https://drive.google.com/drive/folders/abc");
    expect(button("Aprovar material")).toBeTruthy();
  });

  // Conteúdo finalizado sem a resposta do cliente no portal: não pode
  // aparecer como "em preparo", nem prometer um material que já saiu.
  it("mostra como concluído o criativo que a equipe finalizou sem resposta", async () => {
    await mount({ ...comSecoes, status: "finalizado", reviewVersion: 100, approvalStatus: "pending", materialLink: "https://drive.google.com/drive/folders/abc" });
    expect(cartao("Material")?.querySelector(".cd-pill")?.textContent).toBe("Concluído");
    expect(cartao("Publicado")?.querySelector(".cd-pill")?.textContent).toBe("Publicado");
    expect(container.textContent).toContain("Este conteúdo já foi concluído pela equipe.");
    expect(container.textContent).not.toContain("O material será liberado");
    expect(button("Aprovar material")).toBeUndefined();
  });

  it("mostra como liberado o texto com que a equipe seguiu sem resposta", async () => {
    await mount({ ...comSecoes, status: "em_criacao", reviewVersion: 1, approvalStatus: "pending" });
    expect(cartao("Texto")?.querySelector(".cd-pill")?.textContent).toBe("Liberado");
    await click(cartao("Texto"));
    expect(container.textContent).toContain("A equipe seguiu com este conteúdo.");
    expect(button("Aprovar texto")).toBeUndefined();
  });

  it("marca como publicado o conteúdo finalizado", async () => {
    await mount({ ...comSecoes, status: "finalizado", reviewVersion: 100, approvalStatus: "approved", materialLink: "https://drive.google.com/drive/folders/abc" });
    expect(cartao("Publicado")?.querySelector(".cd-pill")?.textContent).toBe("Publicado");
  });
});

describe("sem internet no portal", () => {
  it("a nota só aparece como salva quando chegou de verdade", async () => {
    await act(async () => root.render(<ClientDashboard clientName="Cliente" initialItems={[creative]} events={[]} initialScore={null} />));
    const survey = () => Array.from(container.querySelectorAll("button")).find((item) => item.textContent?.includes("Sua avaliação da Vizantu"));
    await click(survey());
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await click(button("9"));
    expect(container.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(survey()?.textContent).toContain("Avaliar");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));
    await click(button("9"));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(survey()?.textContent).toContain("9/10");
  });

  it("pedir outra data avisa que não foi, e deixa tentar de novo", async () => {
    await mount();
    await click(button("Pedir outra data"));
    await click(container.querySelector(".cd-date-change-form .vz-date-picker"));
    const today = todayIso();
    const past = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-day] button, button[data-day]")).filter((item) => item.disabled);
    expect(past.length > 0 || today.endsWith("-01")).toBe(true);
    await click(Array.from(document.querySelectorAll<HTMLButtonElement>("[data-day] button, button[data-day]")).find((item) => !item.disabled));
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await click(button("Enviar pedido"));
    expect(container.querySelector(".cd-date-error")?.textContent).toBeTruthy();
    expect(button("Enviar pedido")?.disabled).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));
    await click(button("Enviar pedido"));
    expect(container.textContent).toContain("Pedido de nova data enviado");
  });
});
