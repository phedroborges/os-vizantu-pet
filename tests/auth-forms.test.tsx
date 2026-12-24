// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ForgotScreen, LoginScreen, problemOf, ResetScreen } from "../src/components/auth-forms";

let root: Root, container: HTMLDivElement;
const type = (index: number, value: string) => act(async () => {
  const input = container.querySelectorAll("input")[index];
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const submit = () => act(async () => { container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const alertText = () => container.querySelector("[role=alert]")?.textContent;
const mount = (node: React.ReactNode) => act(async () => root.render(node));
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

it("senha errada, excesso de tentativas e falta de internet dizem coisas diferentes", () => {
  expect([400, 401, 429, 500, 0, undefined].map(problemOf)).toEqual(["invalid", "invalid", "limited", "offline", "offline", "offline"]);
});
it("entra com o e-mail sem espaços e só abre o sistema quando a senha confere", async () => {
  const signIn = vi.fn().mockResolvedValueOnce("invalid").mockRejectedValueOnce(new Error("rede")).mockResolvedValue("ok"), enter = vi.fn();
  await mount(<LoginScreen signIn={signIn} enter={enter} />);
  await type(0, "ana@teste.com"); await type(1, "errada"); await submit();
  expect(alertText()).toBe("E-mail ou senha não conferem.");
  await type(1, "outra"); expect(alertText()).toBeUndefined();
  await submit(); expect(alertText()).toContain("internet");
  expect(enter).not.toHaveBeenCalled();
  await submit(); expect(enter).toHaveBeenCalledOnce();
  expect(signIn).toHaveBeenLastCalledWith("ana@teste.com", "outra");
});
it("mostra e esconde a senha", async () => {
  await mount(<LoginScreen signIn={vi.fn()} enter={vi.fn()} expiredLink />);
  expect(container.textContent).toContain("não vale mais");
  await act(async () => container.querySelector<HTMLButtonElement>("[aria-label='Mostrar a senha']")!.click());
  expect(container.querySelectorAll("input")[1].type).toBe("text");
});
it("esqueci a senha não conta se a conta existe e avisa quando nada saiu", async () => {
  const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  await mount(<ForgotScreen send={send} />);
  await type(0, "ana@teste.com"); await submit();
  expect(alertText()).toContain("internet");
  await submit();
  expect(container.textContent).toContain("Se ana@teste.com tiver conta aqui");
});
it("a senha nova precisa de tamanho e de repetição igual antes de ser salva", async () => {
  const save = vi.fn().mockResolvedValueOnce("Escolha outra.").mockResolvedValue(""), enter = vi.fn();
  await mount(<ResetScreen save={save} enter={enter} />);
  await type(0, "curta"); await type(1, "curta"); await submit(); expect(alertText()).toContain("8");
  await type(0, "bem-comprida"); await submit(); expect(alertText()).toContain("diferentes");
  expect(save).not.toHaveBeenCalled();
  await type(1, "bem-comprida"); await submit(); expect(alertText()).toBe("Escolha outra."); expect(enter).not.toHaveBeenCalled();
  await submit(); expect(enter).toHaveBeenCalledOnce();
});
