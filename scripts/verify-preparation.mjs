// Isolated native test profile only. No account or real Soulseek network download.
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import http from "node:http";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = path.resolve(".verification/preparation-native");
await mkdir(root, { recursive: true });
const sample = Buffer.alloc(44 + 88200);
sample.write("RIFF", 0);
sample.writeUInt32LE(sample.length - 8, 4);
sample.write("WAVEfmt ", 8);
sample.writeUInt32LE(16, 16);
sample.writeUInt16LE(1, 20);
sample.writeUInt16LE(1, 22);
sample.writeUInt32LE(44100, 24);
sample.writeUInt32LE(88200, 28);
sample.writeUInt16LE(2, 32);
sample.writeUInt16LE(16, 34);
sample.write("data", 36);
sample.writeUInt32LE(88200, 40);
const requests = [];
const transfers = [];
const fake = http.createServer(async (req, res) => {
  try {
    requests.push(`${req.method} ${req.url}`);
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    let value = null;
    if (req.headers["x-api-key"] !== "native-local-contract-test-api-key") {
      res.writeHead(401).end();
      return;
    }
    if (req.url === "/api/v0/server")
      value = {
        isConnected: true,
        isLoggedIn: true,
        username: "synthetic-peer",
      };
    else if (req.method === "POST" && req.url === "/api/v0/searches")
      value = { id: "11111111-1111-4111-8111-111111111111" };
    else if (req.url.endsWith("/responses"))
      value = [
        {
          username: "synthetic-peer",
          hasFreeUploadSlot: true,
          files: [
            {
              filename: "Audio\\Original.wav",
              size: sample.length,
              length: 1,
              bitRate: 705,
            },
          ],
        },
      ];
    else if (req.method === "GET" && req.url.startsWith("/api/v0/searches/"))
      value = { isComplete: true };
    else if (
      req.method === "POST" &&
      req.url === "/api/v0/transfers/downloads/batches"
    ) {
      await writeFile(
        path.join(root, body.options.destination, "Original.wav"),
        sample,
      );
      const id = "22222222-2222-4222-8222-222222222222";
      transfers.push({
        id,
        batchId: body.id,
        filename: "Audio\\Original.wav",
        bytesTransferred: sample.length,
        state: "Completed, Succeeded",
      });
      value = { batch: { transfers: [{ id }] }, failures: [] };
    } else if (req.url.startsWith("/api/v0/transfers/downloads"))
      value = [
        { username: "synthetic-peer", directories: [{ files: transfers }] },
      ];
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  } catch (e) {
    res.writeHead(500).end();
    console.error(e.message);
  }
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const address = `http://127.0.0.1:${fake.address().port}`;
const browser = await chromium.connectOverCDP("http://127.0.0.1:9224");
try {
  const page = browser.contexts()[0].pages()[0];
  await page.waitForFunction(() => !!window.__TAURI_INTERNALS__);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const invoke = (name, args = {}) =>
    page.evaluate(
      ({ name, args }) => window.__TAURI_INTERNALS__.invoke(name, args),
      { name, args },
    );
  const initial = await invoke("snapshot");
  assert.ok(initial.data_dir.endsWith("fr.local.djlibraryassistant.uxtest2"));
  assert.equal(initial.tracks.length, 0, "Use a fresh isolated UX profile");
  const csv = path.join(root, "preparation.csv");
  await writeFile(csv, "Artiste;Titre\nStudio;Original\n");
  const destination = path.join(root, "export");
  await mkdir(destination, { recursive: true });
  // OS file picker is outside this test. Import and export use the real backend.
  const composer = page.getByRole("region", {
    name: "Créer ma playlist de souhaits",
  });
  await composer
    .getByLabel("Nom de ma playlist", { exact: true })
    .fill("Préparation synthétique");
  await composer.getByLabel("Artiste", { exact: true }).fill("Studio");
  await composer.getByLabel("Titre", { exact: true }).fill("Original");
  await composer
    .getByRole("button", { name: "Ajouter le titre", exact: true })
    .click();
  await composer
    .getByRole("button", { name: "Enregistrer ma playlist", exact: true })
    .click();
  await expect(page.getByText("1 manquants", { exact: true })).toBeVisible();
  assert.equal((await invoke("snapshot")).tracks.length, 0);
  await page.evaluate(
    (destination) =>
      localStorage.setItem("djla-export-destination", destination),
    destination,
  );
  await page.reload();
  await expect(page.getByText("1 manquants", { exact: true })).toBeVisible();
  await page.screenshot({ path: ".verification/preparation-imported.png" });
  await invoke("soulseek_connect", {
    address,
    key: "native-local-contract-test-api-key",
    downloadRoot: root,
  });
  await page.getByRole("button", { name: /02 Compléter/ }).click();
  await page.getByRole("tab", { name: "Soulseek" }).click();
  const panel = page.getByRole("region", {
    name: "Compléter les morceaux manquants",
  });
  await expect(
    panel.getByRole("button", { name: "Rechercher 1 titre(s)", exact: true }),
  ).toBeEnabled();
  assert.ok(
    !requests.some((r) => r.includes("searches") || r.includes("batches")),
  );
  await panel
    .getByRole("button", { name: "Rechercher 1 titre(s)", exact: true })
    .click();
  const radio = panel.getByRole("radio");
  await radio.waitFor({ timeout: 20000 });
  await expect(radio).not.toBeChecked();
  await radio.check();
  await page.screenshot({ path: ".verification/preparation-results.png" });
  await panel
    .getByRole("button", { name: "Vérifier le lot avant téléchargement" })
    .click();
  assert.ok(!requests.some((r) => r.includes("batches")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel
    .getByRole("button", { name: "Confirmer et télécharger le lot" })
    .click();
  await panel
    .getByText("Ajouté à la bibliothèque", { exact: false })
    .waitFor({ timeout: 20000 });
  assert.equal((await invoke("snapshot")).tracks.length, 1);
  await page.getByRole("button", { name: /03 Exporter/ }).click();
  await page
    .getByRole("button", { name: "Prévisualiser l’export", exact: false })
    .click();
  const preview = page.getByRole("region", {
    name: "Vérifier avant de copier",
  });
  await expect(preview).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: ".verification/preparation-export.png" });
  await preview
    .getByRole("button", { name: "Confirmer la copie et créer le M3U8" })
    .click();
  await expect(
    page.getByText("Export terminé et vérifié", { exact: true }),
  ).toBeVisible();
  const { readdir } = await import("node:fs/promises");
  const folders = await readdir(destination, { withFileTypes: true });
  const exported = folders.find((d) => d.isDirectory());
  assert.ok(exported);
  const m3u = await readFile(
    path.join(destination, exported.name, "playlist.m3u8"),
    "utf8",
  );
  assert.ok(m3u.includes(".wav"));
  const reports = [];
  for (const stage of [/01 Playlist/, /02 Compléter/, /03 Exporter/]) {
    await page.getByRole("button", { name: stage }).click();
    for (const width of [1000, 1360, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `overflow ${stage} at ${width}`,
      );
    }
    const axe = await new AxeBuilder({ page }).analyze();
    reports.push({
      stage: String(stage),
      violations: axe.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    });
  }
  assert.deepEqual(errors, []);
  assert.ok(
    reports.every((r) => !r.violations.length),
    JSON.stringify(reports),
  );
  const report = {
    passed: true,
    realWishlistCreatedWithoutFiles: true,
    syntheticDownload: true,
    explicitBatchConfirmation: true,
    realNativeExport: true,
    modalCount: 0,
    errors,
    reports,
  };
  await writeFile(
    ".verification/preparation-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  await new Promise((r) => fake.close(r));
}
