// Vraie application Windows, profil isolé, faux connecteur slskd. Aucun compte réel.
// Construire avant :
//   npx tauri build --debug --no-bundle --config src-tauri/tauri.test.conf.json
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";

const root = await mkdtemp(path.join(tmpdir(), "djla-compte-"));
const local = path.join(root, "local");
const folder = path.join(root, "Téléchargements");
const key = path.join(local, "DJLibraryAssistant-slskd", "automatique");
await mkdir(folder, { recursive: true });
await mkdir(key, { recursive: true });
await writeFile(path.join(key, "cle-api.txt"), "cle-de-test-isolee-123");

// Une seconde de silence en WAV.
const wav = Buffer.alloc(44 + 88200);
wav.write("RIFF", 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(44100, 24);
wav.writeUInt32LE(88200, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(88200, 40);

const requests = [];
const fake = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  requests.push({
    line: `${req.method} ${req.url}`,
    raw,
    auth: req.headers.authorization,
  });
  res.writeHead(200, {
    "Content-Type": "application/json",
    Connection: "close",
  });
  res.end(req.method === "POST" ? '{"token":"jeton"}' : "");
  if (req.method === "DELETE") fake.close();
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));

const app = spawn("src-tauri/target/debug/dj-library-assistant.exe", [], {
  env: {
    ...process.env,
    LOCALAPPDATA: local,
    DJLA_TEST_SLSKD: `http://127.0.0.1:${fake.address().port}`,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9225",
  },
});
const exited = new Promise((r) => app.once("exit", r));
let browser;
try {
  for (let i = 0; !browser; i++) {
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9225");
    } catch (e) {
      if (i > 40) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const page = browser.contexts()[0].pages()[0];
  await page.waitForFunction(() => !!window.__TAURI_INTERNALS__);
  const invoke = (name, args = {}) =>
    page.evaluate(
      ([n, a]) => window.__TAURI_INTERNALS__.invoke(n, a),
      [name, args],
    );
  const { data_dir } = await invoke("snapshot");
  assert.ok(
    data_dir.endsWith("fr.local.djlibraryassistant.test"),
    "Le test exige la version de test isolée.",
  );

  // Profil enregistré et relu.
  await invoke("account_save", { name: "  DJ Test ", watch: true, folder });
  const account = await invoke("account_status");
  assert.equal(account.profile.name, "DJ Test");
  assert.equal(account.profile.folder, folder);
  await assert.rejects(invoke("spotify_client", { id: "court" }));
  await assert.rejects(
    invoke("open_shop", { shop: "inconnue", artist: "a", title: "b" }),
  );

  // Un fichier voulu arrive dans le dossier ; un autre est ignoré.
  const title = `Aurore ${Date.now()}`;
  const { playlist_id } = await invoke("save_wishlist", {
    id: null,
    name: "Set de test",
    wanted: [
      { artist: "Studio", title, duration: null, isrc: "", path: null },
    ],
  });
  const old = new Date(Date.now() - 60000);
  for (const name of [`Studio - ${title}.wav`, "Note vocale.wav"]) {
    await writeFile(path.join(folder, name), wav);
    await utimes(path.join(folder, name), old, old);
  }
  let entries;
  for (let i = 0; i < 40; i++) {
    await invoke("check_incoming");
    entries = await invoke("playlist_entries", { id: playlist_id });
    if (entries[0].status === "reliable") break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(entries[0].status, "reliable");
  const { tracks } = await invoke("snapshot");
  assert.ok(!tracks.some((t) => t.path.includes("Note vocale")));
  await invoke("delete_playlist", { id: playlist_id });
  assert.ok(
    !(await invoke("snapshot")).playlists.some((p) => p.id === playlist_id),
  );
  await page.screenshot({ path: ".verification/compte-natif.png" });

  // Fermeture normale de la fenêtre : le connecteur reçoit l'ordre d'arrêt.
  await browser.close();
  spawn("taskkill", ["/PID", String(app.pid)]);
  const code = await Promise.race([
    exited,
    new Promise((_, no) =>
      setTimeout(() => no(new Error("L’app ne se ferme pas.")), 20000),
    ),
  ]);
  assert.equal(code, 0);
  assert.equal(requests[0]?.line, "POST /api/v0/session");
  assert.ok(requests[0].raw.includes("cle-de-test-isolee-123"));
  assert.equal(requests[1]?.line, "DELETE /api/v0/application");
  assert.equal(requests[1].auth, "Bearer jeton");
  console.log(
    "OK : profil, dossier surveillé, suppression et arrêt du connecteur dans la vraie app.",
  );
} finally {
  if (app.exitCode === null) app.kill();
  fake.close();
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
