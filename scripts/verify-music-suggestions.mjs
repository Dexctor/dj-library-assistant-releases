// Deterministic UI contract; the native live check is separate.
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.isTauri = true;
    const progress = {
      running: false,
      phase: "",
      total: 0,
      processed: 0,
      cached: 0,
      errors: 0,
      current: "",
      cancelled: false,
    };
    window.__TEST_CATALOG__ = { calls: [], saved: null };
    window.__TAURI_INTERNALS__ = {
      invoke: async (name, args) => {
        if (name === "snapshot")
          return {
            tracks: [],
            playlists: [],
            logs: [],
            data_dir: "test",
            progress,
          };
        if (name === "scan_progress") return progress;
        if (name === "playlist_entries") return [];
        if (name === "account_status")
          return {
            profile: {
              name: "Test",
              watch: false,
              folder: "",
              spotify_name: "",
            },
            spotify_ready: true,
            spotify_linked: true,
            soulseek_running: false,
          };
        if (name === "plugin:updater|check") return null;
        if (name.includes("version")) return "0.5.1";
        if (name === "music_suggestions") {
          window.__TEST_CATALOG__.calls.push(args);
          if (args.artist === "Offline")
            throw new Error("Catalogue hors ligne : saisie libre disponible.");
          if (args.title === "Ancien")
            await new Promise((r) => setTimeout(r, 2600));
          return [
            {
              id: args.title,
              artist: args.artist === "Daf Punk" ? "Daft Punk" : args.artist,
              title: args.title === "Get Lcky" ? "Get Lucky" : args.title,
              duration: 248,
              isrc: "SYNTHETIC",
              path: null,
              detail: "Catalogue de test",
            },
          ];
        }
        if (name === "save_wishlist") {
          window.__TEST_CATALOG__.saved = args;
          return {
            playlist_id: 1,
            count: args.wanted.length,
            added: args.wanted.length,
            removed: 0,
          };
        }
        return null;
      },
    };
  });
  await page.goto(process.env.DJLA_URL ?? "http://127.0.0.1:1420");
  const artist = page.getByRole("combobox", { name: "Artiste", exact: true });
  const title = page.getByRole("combobox", { name: "Titre", exact: true });
  await artist.fill("Daf Punk");
  await title.fill("Get Lcky");
  await expect(page.getByRole("option", { name: /Get Lucky/ })).toBeVisible();
  assert.equal(
    (await page.evaluate(() => window.__TEST_CATALOG__.calls)).length,
    1,
    "typing is debounced",
  );
  const violations = (await new AxeBuilder({ page }).analyze()).violations.map(
    (v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }),
  );
  assert.deepEqual(violations, []);
  for (const width of [1000, 1360, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const measure = await page.locator(".music-suggestions").evaluate((e) => ({
      width: e.getBoundingClientRect().width,
      scroll: e.scrollWidth,
      client: e.clientWidth,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    assert.ok(
      !measure.overflow && measure.scroll <= measure.client,
      JSON.stringify(measure),
    );
  }
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.screenshot({ path: ".verification/music-suggestions.png" });
  await title.press("ArrowDown");
  await title.press("Enter");
  await expect(artist).toHaveValue("");
  await expect(title).toHaveValue("");
  await expect(artist).toBeFocused();
  await expect(page.getByText(/^1 titre\(s\)/)).toBeVisible();
  await artist.fill("Offline");
  await title.fill("Libre");
  await expect(page.getByText(/Catalogue hors ligne/)).toBeVisible();
  await page
    .getByRole("button", { name: "Ajouter le titre", exact: true })
    .click();
  await artist.fill("Studio");
  await title.fill("Ancien");
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__TEST_CATALOG__.calls.some((c) => c.title === "Ancien"),
      ),
    )
    .toBe(true);
  await title.fill("Nouveau");
  await expect(page.getByRole("option", { name: /Nouveau/ })).toBeVisible();
  await page.waitForTimeout(2800);
  await expect(page.getByRole("option", { name: /Ancien/ })).toHaveCount(0);
  await page.getByRole("option", { name: /Nouveau/ }).click();
  await expect(page.getByText(/^3 titre\(s\)/)).toBeVisible();
  await expect(artist).toBeFocused();
  await expect(title).toHaveValue("");
  await artist.fill("Studio");
  await title.fill("Modifié librement");
  await page
    .getByRole("button", { name: "Ajouter le titre", exact: true })
    .click();
  await page.getByRole("checkbox", { name: /Suggestions Apple/ }).uncheck();
  const before = await page.evaluate(
    () => window.__TEST_CATALOG__.calls.length,
  );
  await artist.fill("Sans réseau");
  await title.fill("Saisie libre");
  await page.waitForTimeout(1000);
  assert.equal(
    await page.evaluate(() => window.__TEST_CATALOG__.calls.length),
    before,
  );
  await page
    .getByRole("button", { name: "Ajouter le titre", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Enregistrer ma playlist", exact: true })
    .click();
  const saved = await page.evaluate(() => window.__TEST_CATALOG__.saved);
  assert.equal(saved.wanted[0].title, "Get Lucky");
  assert.equal(saved.wanted[0].duration, 248);
  assert.equal(saved.wanted[0].isrc, "SYNTHETIC");
  assert.equal(saved.wanted[2].duration, 248);
  assert.equal(saved.wanted[2].isrc, "SYNTHETIC");
  assert.equal(saved.wanted[3].duration, null);
  assert.equal(saved.wanted[3].isrc, "");
  assert.deepEqual(
    saved.wanted.map((w) => w.title),
    ["Get Lucky", "Libre", "Nouveau", "Modifié librement", "Saisie libre"],
  );
  assert.deepEqual(errors, []);
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: /Suggestions Apple/ }),
  ).not.toBeChecked();
  const report = {
    passed: true,
    synthetic: true,
    debounce: true,
    keyboard: true,
    clickAddsImmediately: true,
    focusReadyForNextTitle: true,
    staleResponsesIgnored: true,
    offlineManualEntry: true,
    disablePersisted: true,
    metadataPreserved: true,
    accessibilityViolations: violations,
    errors,
  };
  await writeFile(
    ".verification/music-suggestions-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
