import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:1420");
  await mkdir(".verification", { recursive: true });
  await page.screenshot({ path: ".verification/preparation-empty.png" });
  const reports = [];
  for (const name of [
    "Préparer un set",
    "Ma bibliothèque",
    "Paramètres",
    "Tableau de bord",
    "Organisation",
  ]) {
    console.log("Checking", name);
    if (["Tableau de bord", "Organisation"].includes(name))
      await page
        .locator(".advanced-navigation")
        .evaluate((e) => (e.open = true));
    await page
      .getByRole("navigation")
      .getByRole("button", { name, exact: true })
      .click();
    const r = await new AxeBuilder({ page }).analyze();
    reports.push({
      page: name,
      violations: r.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    });
    for (const width of [1000, 1360, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${name}: overflow at ${width}`,
      );
    }
    await page.setViewportSize({ width: 1360, height: 900 });
  }
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Préparer un set", exact: true })
    .click();
  await page.getByRole("button", { name: /02 Compléter/ }).click();
  const connection = await new AxeBuilder({ page }).analyze();
  reports.push({
    page: "Soulseek connection",
    violations: connection.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  });
  await writeFile(
    ".verification/ui-report.json",
    JSON.stringify({ reports, errors }, null, 2),
  );
  console.log(JSON.stringify({ reports, errors }, null, 2));
  assert.deepEqual(errors, []);
  assert.ok(reports.every((r) => !r.violations.length));
} finally {
  await browser.close();
}
