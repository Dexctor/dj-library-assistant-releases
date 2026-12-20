// Regression: a fresh installation must allow configuring Soulseek before any import.
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:1420");
  await page
    .locator("nav")
    .getByRole("button", { name: "Mes playlists", exact: true })
    .click();
  const soulseek = page.getByRole("button", { name: /Soulseek/ });
  await expect(soulseek).toBeEnabled();
  await soulseek.click();
  const dialog = page.getByRole("dialog", {
    name: "Soulseek — rechercher les manquants",
  });
  await expect(
    dialog.getByLabel("Identifiant Soulseek", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByLabel("Mot de passe Soulseek", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", {
      name: "Démarrer automatiquement",
      exact: true,
    }),
  ).toBeEnabled();
  await expect(
    dialog.getByRole("button", { name: "Rechercher 0 titre(s)", exact: true }),
  ).toBeDisabled();
  await expect(
    dialog.getByText(
      "Importez ou sélectionnez une playlist après la connexion pour rechercher ses morceaux manquants.",
      { exact: true },
    ),
  ).toBeVisible();
  console.log(
    "PASS: Soulseek connection is accessible with an empty library and no playlist; searches remain disabled.",
  );
} finally {
  await browser.close();
}
