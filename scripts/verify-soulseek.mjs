// Isolated native test profile only. No account or real Soulseek network download.
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import http from "node:http";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = path.resolve(".verification/soulseek-ui");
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const invoke = (name, args = {}) =>
    page.evaluate(
      ({ name, args }) => window.__TAURI_INTERNALS__.invoke(name, args),
      { name, args },
    );
  const initial = await invoke("snapshot");
  assert.ok(
    initial.data_dir.endsWith("fr.local.djlibraryassistant.soulseektest"),
  );
  assert.equal(initial.tracks.length, 0);
  const real = JSON.parse(
    await readFile(
      ".verification/slskd-contract/test-credentials.json",
      "utf8",
    ),
  );
  const offline = await invoke("soulseek_connect", {
    address: real.address,
    key: real.key,
    downloadRoot: real.root,
  });
  assert.equal(offline.isLoggedIn, false);
  await invoke("soulseek_disconnect");
  await writeFile(
    path.join(root, "native.csv"),
    "Artiste;Titre\nStudio;Original\n",
  );
  const imported = await invoke("import_playlist", {
    path: path.join(root, "native.csv"),
    name: "Test Soulseek synthétique",
    mapping: {
      artist: 0,
      title: 1,
      duration: null,
      isrc: null,
      delimiter: ";",
    },
  });
  await invoke("soulseek_connect", {
    address,
    key: "native-local-contract-test-api-key",
    downloadRoot: root,
  });
  assert.ok(
    !requests.some((r) => r.includes("searches") || r.includes("batches")),
  );
  await page
    .locator("nav")
    .getByRole("button", { name: "Paramètres", exact: true })
    .click();
  await page.getByRole("button", { name: "Actualiser les données" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Mes playlists", exact: true })
    .click();
  await page.getByRole("button", { name: /Soulseek · 1 manquant/ }).click();
  const dialog = page.getByRole("dialog", {
    name: "Soulseek — rechercher les manquants",
  });
  await dialog.waitFor();
  await dialog
    .getByRole("button", { name: "Sélectionner 1 titre(s)", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Rechercher 1 titre(s)", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Résultats pour Original" }).click();
  await dialog.getByRole("radio").waitFor({ timeout: 20000 });
  assert.equal(await dialog.getByRole("radio").isChecked(), false);
  await dialog.getByRole("radio").check();
  await dialog
    .getByRole("button", { name: "Vérifier le lot avant téléchargement" })
    .click();
  const confirm = dialog.getByRole("button", {
    name: "Confirmer et télécharger le lot",
  });
  await expect(confirm).toBeDisabled();
  assert.ok(!requests.some((r) => r.includes("batches")));
  await dialog
    .getByRole("checkbox", { name: /Je valide ces fichiers/ })
    .check();
  await confirm.click();
  await dialog
    .getByText("Ajouté à la bibliothèque", { exact: false })
    .waitFor({ timeout: 20000 });
  const status = await invoke("soulseek_status");
  assert.equal(status.downloads[0].imported, true);
  const entries = await invoke("playlist_entries", {
    id: imported.playlist_id,
  });
  assert.equal(entries[0].status, "reliable");
  assert.equal(entries[0].manual, true);
  const snapshot = await invoke("snapshot");
  assert.equal(snapshot.tracks.length, 1);
  const axe = await new AxeBuilder({ page }).analyze();
  const violations = axe.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => ({
      target: n.target,
      summary: n.failureSummary,
    })),
  }));
  await page.screenshot({ path: ".verification/soulseek-ui.png" });
  const report = {
    passed: true,
    realSlskdOfflineContract: true,
    syntheticDownloadImported: true,
    manualChoiceRequired: true,
    batchConfirmationRequired: true,
    libraryFiles: snapshot.tracks.length,
    accessibility: violations,
    pageErrors: errors,
    requests,
  };
  await writeFile(
    ".verification/soulseek-report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
  assert.deepEqual(violations, []);
} finally {
  await browser.close();
  await new Promise((r) => fake.close(r));
}
