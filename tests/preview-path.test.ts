import { expect, it } from "vitest";
import { previewPath } from "@/proxy";

it("na prévia, o endereço do sistema abre a tela de exemplo em vez de pedir uma senha real", () => {
  expect(previewPath("/")).toBe("/design-system/os");
  expect(previewPath("/login", "?next=/configuracoes")).toBe("/design-system/os/entrar?next=/configuracoes");
  expect(previewPath("/forgot-password")).toBe("/design-system/os/entrar?tela=esqueci");
  expect(previewPath("/reset-password")).toBe("/design-system/os/entrar?tela=nova");
  expect(previewPath("/configuracoes", "?aba=perfil")).toBe("/design-system/os/configuracoes?aba=perfil");
  expect(previewPath("/membros")).toBe("/design-system/os/configuracoes?aba=membros");
  expect(previewPath("/planos/pet-0-now", "?pacote=x")).toBe("/design-system/os/planos/pet-0-now?pacote=x");
  expect(previewPath("/marcas/antiga")).toBe("/design-system/os/planos");
});
it("não mexe em link de cliente, API nem na própria prévia", () => {
  for (const path of ["/c/token", "/p/token", "/api/tasks", "/design-system/os", "/constructor"]) expect(previewPath(path), path).toBeNull();
});
