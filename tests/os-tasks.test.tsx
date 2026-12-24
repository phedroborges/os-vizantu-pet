// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { TarefasView } from "@/components/tarefas-view";
import { normalizePreferences, defaultPreferences } from "@/lib/preferences";
import { todayIso } from "@/lib/dates";
import type { Task } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

function example(name: string, dueDate: string, status: Task["status"] = "em_criacao", assigneeId = "eu"): Task {
  return {
    id: name,
    name,
    projectId: "p",
    kind: "tarefa",
    status,
    dueDate,
    assigneeId,
    lists: [],
    images: [],
    formatTagIds: [],
    channelTagIds: [],
    categoryTagIds: [],
    comments: [],
    statusHistory: [],
    createdAt: dueDate,
    updatedAt: dueDate,
  };
}

it("ordena prazos, combina atalhos com filtros e mantém a prévia sem gravações", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    const tasks = [
      example("Próxima", "2099-02-02"),
      example("Hoje", todayIso()),
      example("Texto", "2020-01-02", "aprovacao_copy", "outra"),
      example("Antiga", "2020-01-01"),
      example("Peça", "2020-01-01", "para_aprovacao"),
      example("Fechada", todayIso(), "finalizado"),
    ];
    await act(async () =>
      root.render(
        <TarefasView
          preview
          canEdit={false}
          currentUserId="eu"
          initialTasks={tasks}
          initialPreferences={defaultPreferences()}
          initialProjects={[]}
          initialMembers={[]}
          initialFormatTags={[]}
          initialChannelTags={[]}
          initialStatusColors={[]}
        />,
      ),
    );
    const names = () => Array.from(host.querySelectorAll(".task-name"), (node) => node.textContent);
    const click = async (label: string) => {
      const button = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.startsWith(label));
      expect(button).toBeDefined();
      await act(async () => button!.click());
    };
    expect(names()).toEqual(["Antiga", "Texto", "Hoje", "Próxima", "Peça"]);
    await click("Em atraso");
    expect(names()).toEqual(["Antiga", "Texto"]);
    await click("Minhas tarefas");
    expect(names()).toEqual(["Antiga"]);
    await click("Em aprovação");
    expect(names()).toEqual(["Peça"]);
    await click("Vencem hoje");
    expect(names()).toEqual(["Hoje"]);
    await click("Calendário");
    expect(host.querySelector(".vz-cal-card__title")?.textContent).toBe("Hoje");
    await click("Quadro");
    expect(host.querySelector(".board-open strong")?.textContent).toBe("Hoje");
    expect(host.querySelectorAll(".task-lane")).toHaveLength(1);
    await click("Mostrar etapas vazias");
    expect(host.querySelectorAll(".task-lane")).toHaveLength(12);
    await click("Lista");
    expect(names()).toEqual(["Hoje"]);
    await click("Todas as tarefas");
    expect(names()).toEqual(["Antiga", "Hoje", "Próxima", "Peça"]);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("reabre o quadro salvo nas preferências", () => {
  expect(normalizePreferences({ taskView: "quadro" }).taskView).toBe("quadro");
});
