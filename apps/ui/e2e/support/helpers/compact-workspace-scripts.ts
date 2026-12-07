import { expect, type Locator, type Page } from "@playwright/test";

/** The compact ⋯ sheet. Its trigger shares "Workspace actions" with the sidebar row kebabs. */
export function compactWorkspaceMenu(page: Page): Locator {
  return page.getByTestId("workspace-header-menu-content");
}

export async function openCompactWorkspaceMenu(page: Page): Promise<void> {
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(compactWorkspaceMenu(page)).toBeVisible({ timeout: 10_000 });
}

export function menuRow(page: Page, name: string | RegExp): Locator {
  return compactWorkspaceMenu(page).getByRole("menuitem", { name });
}

export async function goBackInMenu(page: Page): Promise<void> {
  await backButton(page).click();
}

export async function closeCompactWorkspaceMenu(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: "Bottom sheet backdrop" })
    .first()
    .click({ position: { x: 12, y: 12 } });
  await expect(compactWorkspaceMenu(page)).toBeHidden({ timeout: 10_000 });
}

function backButton(page: Page): Locator {
  return compactWorkspaceMenu(page).getByRole("button", { name: "Back" });
}
