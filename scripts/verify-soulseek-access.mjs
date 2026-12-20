// Fresh installation: connect before importing, without opening a modal.
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  await page.goto(process.env.DJLA_URL ?? "http://127.0.0.1:1420");
  await page.getByRole("button", { name: /02 Compléter/ }).click();
  await page.getByRole("tab", { name: "Soulseek" }).click();
  const panel = page.getByRole("region", {
    name: "Compléter les morceaux manquants",
  });
  await expect(
    panel.getByLabel("Identifiant Soulseek", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByLabel("Mot de passe Soulseek", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", {
      name: "Démarrer automatiquement",
      exact: true,
    }),
  ).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: ".verification/preparation-connection.png" });
  console.log(
    "PASS: account connection accessible before import, with no modal.",
  );
} finally {
  await browser.close();
}
