// Verification only: connect to an explicitly enabled local WebView2 debugging port.
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
const root = path.resolve(".verification/fixtures");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9223");
const page = browser.contexts()[0].pages()[0];
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const invoke = (command, args = {}) =>
  page.evaluate(
    ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
    { command, args },
  );
const waitScan = async () => {
  for (let n = 0; n < 300; n++) {
    const p = await invoke("scan_progress");
    if (!p.running) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Scan timeout");
};
try {
  assert.equal(await page.title(), "DJ Library Assistant");
  await invoke("start_scan", { roots: [path.join(root, "Musique Été")] });
  const progress = await waitScan();
  assert.equal(progress.processed, 4);
  assert.equal(progress.errors, 1);
  const snapshot = await invoke("snapshot");
  const tracks = snapshot.tracks.filter((t) => t.path.includes(root));
  assert.equal(tracks.length, 4);
  assert.equal(tracks.filter((t) => t.error).length, 1);
  const original = tracks.find((t) => t.path.endsWith("01-original.wav"));
  assert.equal(original.title, "Lumière");
  assert.equal(original.artist, "Studio Test");
  assert.ok(Math.abs(original.duration - 1) < 0.02);
  const csv = path.join(root, "set.csv");
  const preview = await invoke("csv_preview", { path: csv });
  assert.equal(preview.delimiter, ";");
  const imported = await invoke("import_playlist", {
    path: csv,
    name: "Set de vérification",
    mapping: { artist: 0, title: 1, duration: 2, isrc: null, delimiter: ";" },
  });
  let entries = await invoke("playlist_entries", { id: imported.playlist_id });
  assert.deepEqual(
    entries.map((e) => e.status),
    ["reliable", "reliable", "missing"],
  );
  await invoke("save_decision", {
    entryId: entries[2].id,
    trackId: original.id,
  });
  entries = await invoke("playlist_entries", { id: imported.playlist_id });
  assert.equal(entries[2].manual, true);
  assert.equal(entries[2].track_id, original.id);
  await invoke("import_playlist", {
    path: csv,
    name: "Set de vérification",
    mapping: { artist: 0, title: 1, duration: 2, isrc: null, delimiter: ";" },
  });
  entries = await invoke("playlist_entries", { id: imported.playlist_id });
  assert.equal(entries[2].manual, true);
  const plan = await invoke("preview_copy", {
    destination: path.join(root, "exports"),
    label: "Set de vérification",
    mode: "playlist",
    trackIds: [],
    playlistId: imported.playlist_id,
  });
  assert.equal(plan.items.length, 3);
  const exported = await invoke("execute_copy", { token: plan.token });
  assert.equal(exported.copied, 2);
  assert.equal(exported.skipped_duplicates, 1);
  const m3u = await readFile(exported.playlist, "utf8");
  assert.equal(m3u.trim().split("\n").length, 4);
  assert.equal(m3u.trim().split("\n")[1], m3u.trim().split("\n")[3]);
  const limits = {
    max_files: 10000,
    max_total: 8 * 1024 ** 3,
    max_file: 1024 ** 3,
    max_ratio: 200,
  };
  await assert.rejects(
    invoke("preview_archive", { path: path.join(root, "evil.zip"), limits }),
  );
  const archive = await invoke("preview_archive", {
    path: path.join(root, "safe.zip"),
    limits,
  });
  assert.equal(archive.audio_count, 1);
  const extracted = await invoke("extract_archive", {
    token: archive.token,
    destination: path.join(root, "exports"),
  });
  await waitScan();
  assert.deepEqual(
    await readFile(path.join(extracted, "sous-dossier", "01-original.wav")),
    await readFile(original.path),
  );
  await page.getByRole("button", { name: "Paramètres", exact: true }).click();
  await page.getByRole("button", { name: "Actualiser les données" }).click();
  await page.getByRole("button", { name: /^Ma bibliothèque/ }).click();
  await page.getByRole("table", { name: "Fichiers musicaux" }).waitFor();
  await page
    .getByRole("textbox", { name: "Rechercher dans la bibliothèque" })
    .fill("Lumière");
  assert.ok((await page.locator(".virtual-row").count()) >= 2);
  await page.screenshot({ path: ".verification/native-library.png" });
  const axe = await new AxeBuilder({ page }).analyze();
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    sidebar: document
      .querySelector(".sidebar")
      .getBoundingClientRect()
      .toJSON(),
    main: document.querySelector("main").getBoundingClientRect().toJSON(),
  }));
  assert.ok(layout.scrollWidth <= layout.width);
  await page
    .getByRole("button", { name: "Mes playlists", exact: true })
    .click();
  await page
    .locator(".virtual-row")
    .first()
    .getByRole("button", { name: "Vérifier" })
    .click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("dialog").count(), 0);
  const report = {
    passed: true,
    progress,
    tracks: tracks.map((t) => ({
      title: t.title,
      artist: t.artist,
      error: t.error,
      duration: t.duration,
    })),
    entries: entries.map((e) => ({
      title: e.title,
      status: e.status,
      manual: e.manual,
    })),
    exported,
    extracted,
    layout,
    accessibility: axe.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        summary: n.failureSummary,
      })),
    })),
    errors,
    data_dir: snapshot.data_dir,
  };
  await mkdir(".verification", { recursive: true });
  await writeFile(
    ".verification/native-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
