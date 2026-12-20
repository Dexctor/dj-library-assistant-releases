// UI contract test with synthetic Spotify metadata. No external account is used.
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
    let saved = null;
    window.__TEST_LIKES__ = { saved: null, offsets: [] };
    window.__TAURI_INTERNALS__ = {
      invoke: async (name, args) => {
        if (name === "snapshot")
          return {
            tracks: [],
            playlists: saved
              ? [
                  {
                    id: 1,
                    name: saved.name,
                    source: "wishlist:test",
                    count: saved.wanted.length,
                  },
                ]
              : [],
            logs: [],
            data_dir: "synthetic-ui",
            progress,
          };
        if (name === "scan_progress") return progress;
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
        if (name === "spotify_liked") {
          window.__TEST_LIKES__.offsets.push(args.offset);
          return {
            items: Array.from({ length: args.offset ? 1 : 50 }, (_, i) => ({
              artist: "Studio",
              title: args.offset ? "Dernier like" : `Titre ${i}`,
              duration: 180,
              isrc: `TEST${i}`,
              path: null,
            })),
            total: 51,
            next_offset: args.offset ? null : 50,
          };
        }
        if (name === "save_wishlist") {
          saved = args;
          window.__TEST_LIKES__.saved = args;
          return {
            playlist_id: 1,
            count: args.wanted.length,
            added: args.wanted.length,
            removed: 0,
          };
        }
        if (name === "playlist_entries")
          return saved.wanted.map((w, i) => ({
            ...w,
            id: i + 1,
            position: i,
            track_id: null,
            manual: false,
            status: "missing",
            reasons: [],
            candidates: [],
          }));
        if (name === "plugin:updater|check") return null;
        if (name.includes("version")) return "0.5.0";
        if (name === "soulseek_status")
          return {
            configured: false,
            queueing: false,
            progress: {
              running: false,
              total: 0,
              processed: 0,
              current: "",
              error: null,
            },
            results: [],
            downloads: [],
          };
        return null;
      },
    };
  });
  await page.goto(process.env.DJLA_URL ?? "http://127.0.0.1:1420");
  await page
    .getByRole("button", { name: "Mes likes Spotify", exact: true })
    .click();
  const panel = page.getByRole("region", { name: "Choisir mes likes Spotify" });
  await panel
    .getByRole("button", { name: "Se connecter et voir mes likes" })
    .click();
  await panel.getByRole("checkbox").first().check();
  await panel.getByRole("button", { name: "Charger tous mes likes" }).click();
  await panel.getByRole("checkbox").last().check();
  await panel.getByLabel("Filtrer les likes chargés").fill("Dernier");
  await expect(panel.getByRole("checkbox")).toHaveCount(1);
  await expect(panel.getByRole("checkbox")).toBeChecked();
  for (const width of [1000, 1360, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.screenshot({ path: ".verification/spotify-likes-selection.png" });
  const accessibility = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    accessibility.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
    [],
  );
  await panel.getByRole("button", { name: "Créer avec 2 titre(s)" }).click();
  await expect(page.getByText("2 manquants", { exact: true })).toBeVisible();
  const result = await page.evaluate(() => window.__TEST_LIKES__);
  assert.deepEqual(result.offsets, [0, 50]);
  assert.deepEqual(
    result.saved.wanted.map((w) => w.title),
    ["Titre 0", "Dernier like"],
  );
  assert.ok(result.saved.wanted.every((w) => w.path === null));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await writeFile(
    ".verification/spotify-likes-report.json",
    JSON.stringify(
      {
        passed: true,
        synthetic: true,
        selectedTitles: 2,
        pagination: true,
        accessibilityViolations: 0,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: liked tracks selection, pagination, filtering, metadata-only wishlist and accessibility (synthetic Spotify).",
  );
} finally {
  await browser.close();
}
