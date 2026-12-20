// Contrôle du profil, des comptes liés, du brouillon et des boutiques (commandes simulées).
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
const url = process.env.DJLA_URL ?? "http://127.0.0.1:1420";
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
    const t = (window.__TEST__ = {
      calls: [],
      found: [],
      present: false,
      playlist: null,
      account: {
        profile: { name: "", watch: false, folder: "", spotify_name: "" },
        spotify_ready: false,
        spotify_linked: false,
        soulseek_running: true,
      },
    });
    const answers = {
      snapshot: () => ({
        tracks: [],
        logs: [],
        data_dir: "test",
        progress,
        playlists: t.playlist
          ? [
              {
                id: 1,
                name: t.playlist.name,
                source: "wishlist:test",
                count: t.playlist.wanted.length,
              },
            ]
          : [],
      }),
      scan_progress: () => progress,
      account_status: () => structuredClone(t.account),
      account_save: (a) => {
        Object.assign(t.account.profile, {
          name: a.name,
          watch: a.watch,
          folder: a.folder ?? "C:\\Users\\Test\\Downloads",
        });
      },
      spotify_client: (a) => {
        if (a.id.length !== 32) throw "Ce Client ID n’a pas le bon format.";
        t.account.spotify_ready = true;
      },
      spotify_link: () => {
        t.account.spotify_linked = true;
        t.account.profile.spotify_name = "DJ Test";
      },
      spotify_unlink: () => {
        t.account.spotify_linked = false;
      },
      soulseek_shutdown: () => {
        t.account.soulseek_running = false;
      },
      check_incoming: () => t.found.splice(0),
      save_wishlist: (a) => {
        t.playlist = a;
        return { playlist_id: 1, count: a.wanted.length, added: 1, removed: 0 };
      },
      delete_playlist: () => {
        t.playlist = null;
      },
      playlist_entries: () =>
        (t.playlist?.wanted ?? []).map((w, i) => ({
          ...w,
          id: i + 1,
          position: i,
          track_id: null,
          manual: false,
          status: i === 0 && t.present ? "reliable" : "missing",
          reasons: [],
          candidates: [],
        })),
      soulseek_status: () => ({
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
      }),
      music_suggestions: () => [],
    };
    window.__TAURI_INTERNALS__ = {
      invoke: async (name, args) => {
        t.calls.push({ name, args });
        if (name.includes("version")) return "0.6.0";
        return answers[name]?.(args) ?? null;
      },
    };
  });
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const check = async (name) => {
    for (const width of [1000, 1920, 1360]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${name} : débordement à ${width}`,
      );
    }
    const r = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      r.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      [],
      name,
    );
    await page.screenshot({
      path: `.verification/compte-${name}.png`,
      fullPage: true,
    });
  };
  const called = (name) =>
    page.evaluate(
      (n) => window.__TEST__.calls.filter((c) => c.name === n),
      name,
    );

  // Premier lancement : création du profil.
  await page.goto(url);
  await page.getByLabel("Ton nom ou ton nom de DJ").fill("DJ Été");
  await check("bienvenue");
  await button("Créer mon profil").click();
  await expect(page.getByRole("heading", { name: "DJ Été" })).toBeVisible();

  // Spotify sans Client ID : une marche à suivre, pas d'erreur.
  const spotify = page.getByRole("region", { name: "Spotify" });
  await check("page");
  await spotify.getByLabel("Client ID Spotify").fill("court");
  await button("Enregistrer", spotify).click();
  await expect(page.getByRole("alert")).toContainText("bon format");
  await spotify.getByLabel("Client ID Spotify").fill("a".repeat(32));
  await button("Enregistrer", spotify).click();
  await button("Lier mon compte Spotify", spotify).click();
  await expect(spotify).toContainText("Lié : DJ Test");
  const soulseek = page.getByRole("region", { name: "Soulseek" });
  await button("Arrêter", soulseek).click();
  await expect(soulseek).toContainText("Arrêté");

  // Brouillon : ni un autre écran ni un redémarrage ne font perdre la saisie.
  await button("Préparer un set").click();
  const artist = page.getByRole("combobox", { name: "Artiste", exact: true });
  const title = page.getByRole("combobox", { name: "Titre", exact: true });
  const add = async (a, t) => {
    await artist.fill(a);
    await title.fill(t);
    await button("Ajouter le titre").click();
  };
  await add("Studio", "Aurore");
  await add("Autre", "Nuit & Jour");
  await button("Mes likes Spotify").click();
  await button("Fermer Choisir mes likes Spotify").click();
  await expect(page.getByText("Nuit & Jour", { exact: true })).toBeVisible();
  await page.reload();
  await page.evaluate(() => {
    Object.assign(window.__TEST__.account.profile, { name: "DJ Été" });
  });
  await button("Plus tard").click();
  await expect(page.getByText("Nuit & Jour", { exact: true })).toBeVisible();
  await button("Enregistrer ma playlist").click();
  await expect(button("Modifier les titres")).toBeVisible();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("djla-draft-new")),
    null,
  );
  await check("playlist");

  // Boutiques : bonne recherche, puis titre suivant.
  await page.getByRole("button", { name: /02 Compléter/ }).click();
  const shops = page.getByRole("region", { name: "Trouver en boutique" });
  await shops.getByRole("button", { name: /Bandcamp/ }).click();
  assert.deepEqual((await called("open_shop")).at(-1).args, {
    shop: "bandcamp",
    artist: "Studio",
    title: "Aurore",
  });
  await check("boutiques");
  await button("Suivant", shops).click();
  await expect(
    shops.getByRole("heading", { name: "Nuit & Jour" }),
  ).toBeVisible();

  // Dossier surveillé : le titre reconnu quitte la liste des manquants.
  await button("Activer", shops).click();
  await page.getByLabel("Ton nom ou ton nom de DJ").fill("DJ Été");
  await button("Enregistrer", page.locator(".account-name")).click();
  await page.evaluate(() => {
    window.__TEST__.found = ["Studio — Aurore"];
    window.__TEST__.present = true;
  });
  await button(
    "Activer",
    page.getByRole("region", { name: "Dossier de téléchargement" }),
  ).click();
  await expect(
    page.getByText("Nouveau fichier reconnu : Studio — Aurore"),
  ).toBeVisible();
  await button("Préparer un set").click();
  await expect(shops).toContainText("Titre 1 sur 1");

  // Suppression avec confirmation.
  await page.getByRole("button", { name: /01 Playlist/ }).click();
  await button("Supprimer la playlist").click();
  await button("Garder").click();
  assert.equal((await called("delete_playlist")).length, 0);
  await button("Supprimer la playlist").click();
  await button("Supprimer", page.getByRole("dialog")).click();
  await expect(page.getByText(/Playlist supprimée/)).toBeVisible();

  await button("Paramètres").click();
  await check("parametres");
  assert.deepEqual(errors, []);
  console.log(
    "OK : profil, comptes, brouillon, boutiques, dossier, suppression.",
  );
} finally {
  await browser.close();
}
