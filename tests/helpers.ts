import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { FIXTURE_PATH, TEST_CRIATIVO_EMAIL, TEST_EMAIL, TEST_PASSWORD } from "./global-setup";

export function fixtures(): { memberId: string; viewerId: string; projectId: string } {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf-8"));
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

export async function loginAsTestDono(page: Page) {
  await login(page, TEST_EMAIL);
}

export async function loginAsTestCriativo(page: Page) {
  await login(page, TEST_CRIATIVO_EMAIL);
}
