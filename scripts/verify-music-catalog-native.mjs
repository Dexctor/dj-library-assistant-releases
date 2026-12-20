// Explicit live metadata test, isolated profile only. No account or audio download.
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9224");
try {
  const page = browser.contexts()[0].pages()[0];
  await page.waitForFunction(() => !!window.__TAURI_INTERNALS__);
  const invoke = (name, args = {}) =>
    page.evaluate(
      ({ name, args }) => window.__TAURI_INTERNALS__.invoke(name, args),
      { name, args },
    );
  const initial = await invoke("snapshot");
  assert.ok(
    initial.data_dir.endsWith("fr.local.djlibraryassistant.catalogtest052"),
  );
  assert.equal(initial.playlists.length, 0);
  await page
    .getByRole("combobox", { name: "Artiste", exact: true })
    .fill("Daf Punk");
  await page
    .getByRole("combobox", { name: "Titre", exact: true })
    .fill("Get Lcky");
  const option = page
    .getByRole("option")
    .filter({ hasText: "Get Lucky" })
    .first();
  await option.waitFor({ timeout: 35000 });
  assert.ok((await option.textContent()).includes("Apple/iTunes"));
  const accessibility = (
    await new AxeBuilder({ page }).analyze()
  ).violations.map((v) => v.id);
  assert.deepEqual(accessibility, []);
  await page.screenshot({ path: ".verification/music-catalog-live.png" });
  await option.click();
  await expect(
    page.getByRole("combobox", { name: "Artiste", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "Artiste", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("combobox", { name: "Titre", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByText("1 titre(s) souhaité(s)", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Enregistrer ma playlist", exact: true })
    .click();
  await expect(page.getByText("1 manquants", { exact: true })).toBeVisible();
  const saved = await invoke("snapshot");
  assert.equal(saved.tracks.length, 0);
  const entries = await invoke("playlist_entries", {
    id: saved.playlists[0].id,
  });
  assert.equal(entries[0].title, "Get Lucky");
  assert.ok(entries[0].duration > 0);
  assert.equal(entries[0].path, null);
  const start = Date.now();
  const cached = await invoke("music_suggestions", {
    artist: "Daf Punk",
    title: "Get Lcky",
  });
  const cacheMs = Date.now() - start;
  assert.ok(cached.some((s) => s.title === "Get Lucky"));
  assert.ok(cacheMs < 1500, `cache response ${cacheMs}ms`);
  const report = {
    passed: true,
    liveAppleMetadata: true,
    query: { artist: "Daf Punk", title: "Get Lcky" },
    selected: { artist: entries[0].artist, title: entries[0].title },
    persistedWithoutAudio: true,
    cacheMs,
    accessibility,
  };
  await writeFile(
    ".verification/music-catalog-live-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
