import { useCallback, useEffect, useRef, useState } from "react";

import {
  Library as LibraryIcon,
  ListMusic,
  Settings,
  AudioLines,
  CircleUser,
  Check,
  X,
  RefreshCw,
  TriangleAlert,
  MessageSquareText,
} from "lucide-react";

import { command, file, native, folders } from "./api";

import type {
  Account,
  ArchivePreview,
  CsvPreview,
  Entry,
  Limits,
  Page,
  ScanProgress,
  Snapshot,
} from "./types";

import { Button } from "./components/ui/button";

import { Library } from "./components/Library";

import { Playlists } from "./components/Playlists";

import { ImportDialog } from "./components/ImportDialog";

import { Organizer } from "./components/Organizer";

import { ArchiveDialog } from "./components/ArchiveDialog";

import { UpdateDialog } from "./components/UpdateDialog";

import { Feedback } from "./components/Feedback";

import { SpotifyDialog } from "./components/SpotifyDialog";
import { SoulseekDialog } from "./components/SoulseekDialog";
import { WishlistComposer, clearDraft } from "./components/WishlistComposer";
import { AccountPage, Welcome } from "./components/Account";
import { Shops } from "./components/Shops";
import { Dialog } from "./components/ui/dialog";

import {
  PreparationWorkspace,
  type PreparationStage,
} from "./components/PreparationWorkspace";

import { getVersion } from "@tauri-apps/api/app";

const emptyProgress: ScanProgress = {
  running: false,

  phase: "",

  total: 0,

  processed: 0,

  cached: 0,

  errors: 0,

  current: "",

  cancelled: false,
};

const initial: Snapshot = {
  tracks: [],

  playlists: [],

  logs: [],

  progress: emptyProgress,

  data_dir: "",
};

const nav = [
  { id: "playlists", label: "Préparer un set", icon: ListMusic },

  { id: "library", label: "Ma bibliothèque", icon: LibraryIcon },

  { id: "account", label: "Mon compte", icon: CircleUser },

  { id: "feedback", label: "Remarques", icon: MessageSquareText },

  { id: "settings", label: "Paramètres", icon: Settings },
] as const;

export default function App() {
  const [page, setPage] = useState<Page>("playlists");
  const [preparationStage, setPreparationStage] =
    useState<PreparationStage>("playlist");

  const [data, setData] = useState(initial);

  const [progress, setProgress] = useState(emptyProgress);

  const [selected, setSelected] = useState<Set<number>>(new Set());

  const [error, setError] = useState("");

  const [notice, setNotice] = useState("");

  const [busy, setBusy] = useState(false);

  const [active, setActive] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const [entries, setEntries] = useState<Entry[]>([]);

  const [loadingEntries, setLoadingEntries] = useState(false);

  const [importing, setImporting] = useState<{
    path: string;

    preview: CsvPreview | null;
  } | null>(null);

  const [archive, setArchive] = useState<ArchivePreview | null>(null);

  const [orgPlaylist, setOrgPlaylist] = useState<number | null>(null);

  const [limits, setLimits] = useState<Limits>({
    max_files: 10000,

    max_total: 8 * 1024 ** 3,

    max_file: 1024 ** 3,

    max_ratio: 200,
  });

  const [version, setVersion] = useState("");

  const [account, setAccount] = useState<Account | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [source, setSource] = useState<"shops" | "soulseek">("shops");
  const [deleting, setDeleting] = useState(false);
  const spotifyLinked = !!account?.spotify_linked;

  const [spotifyOpen, setSpotifyOpen] = useState(false);

  const [updateRequest, setUpdateRequest] = useState(0);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  useEffect(() => {
    if (!native) return;

    void getVersion().then(setVersion);

    void command("account_status", undefined)
      .then((a) => {
        setAccount(a);
        setWelcome(!a.profile.name);
      })
      .catch(() => {});

    // Renvoie en silence les remarques restées en attente (hors ligne la dernière fois).
    void command("flush_feedback", undefined).catch(() => {});
  }, []);

  const matchGeneration = useRef(0);

  const scanRequested = useRef(false);

  const fail = useCallback(
    (e: unknown) => setError(e instanceof Error ? e.message : String(e)),

    [],
  );

  const reload = useCallback(async () => {
    const s = await command("snapshot", undefined);

    setData(s);

    setProgress(s.progress);

    setActive((current) => current ?? s.playlists[0]?.id ?? null);
  }, []);

  const loadEntries = useCallback(async () => {
    if (active === null) {
      setEntries([]);

      return;
    }

    const generation = ++matchGeneration.current;

    setLoadingEntries(true);

    try {
      const e = await command("playlist_entries", { id: active });

      if (generation === matchGeneration.current) setEntries(e);
    } finally {
      if (generation === matchGeneration.current) setLoadingEntries(false);
    }
  }, [active]);

  useEffect(() => {
    if (native) void reload().catch(fail);
  }, [reload, fail]);

  useEffect(() => {
    if (native) void loadEntries().catch(fail);
  }, [loadEntries, data.tracks, data.playlists, fail]);

  useEffect(() => {
    if (!native) return;

    let stopped = false;

    let timer: ReturnType<typeof setTimeout>;

    let wasRunning = false;

    const poll = async () => {
      try {
        const p = await command("scan_progress", undefined);

        if (stopped) return;

        setProgress((previous) =>
          JSON.stringify(previous) === JSON.stringify(p) ? previous : p,
        );

        if ((wasRunning || scanRequested.current) && !p.running) {
          scanRequested.current = false;

          await reload();
        }

        wasRunning = p.running;
      } catch (e) {
        if (!stopped) fail(e);
      }

      if (!stopped) timer = setTimeout(() => void poll(), 500);
    };

    void poll();

    return () => {
      stopped = true;

      clearTimeout(timer);
    };
  }, [reload, fail]);

  const loadAccount = useCallback(
    async () => setAccount(await command("account_status", undefined)),
    [],
  );

  // Dossier surveillé : les morceaux téléchargés rejoignent leur playlist tout seuls.
  const watching = !!account?.profile.watch;
  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let failed = false;
    const look = async () => {
      try {
        const found = await command("check_incoming", undefined);
        failed = false;
        if (found.length && !stopped) {
          setNotice(
            found.length === 1
              ? `Nouveau fichier reconnu : ${found[0]}`
              : `${found.length} nouveaux fichiers reconnus.`,
          );
          await reload();
        }
      } catch (e) {
        // Une seule alerte, pas une toutes les dix secondes.
        if (!stopped && !failed) fail(e);
        failed = true;
      }
      if (!stopped) timer = setTimeout(() => void look(), 10000);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [watching, reload, fail]);

  const openSpotify = () => {
    if (!spotifyLinked) {
      setPage("account");
      return;
    }
    setComposing(false);
    setImporting(null);
    setSpotifyOpen(true);
    setPage("playlists");
    setPreparationStage("playlist");
  };

  const removePlaylist = async () => {
    if (active === null) return;
    setDeleting(false);
    try {
      await command("delete_playlist", { id: active });
      clearDraft(active);
      setActive(null);
      await done("Playlist supprimée. Vos fichiers sont toujours là.");
    } catch (e) {
      fail(e);
    }
  };

  const onScan = async () => {
    setError("");

    try {
      const roots = await folders(true);

      if (roots.length) {
        await command("start_scan", { roots });

        scanRequested.current = true;

        setProgress({
          ...emptyProgress,

          running: true,

          phase: "Exploration des dossiers",
        });

        setNotice(
          "Scan lancé. Vous pouvez continuer à parcourir la bibliothèque.",
        );
      }
    } catch (e) {
      fail(e);
    }
  };

  const onImport = async () => {
    setError("");

    setBusy(true);

    try {
      const path = await file(["csv", "m3u", "m3u8"]);

      if (path) {
        const preview = path.toLowerCase().endsWith(".csv")
          ? await command("csv_preview", { path })
          : null;

        setPage("playlists");
        setPreparationStage("playlist");
        setComposing(false);
        setSpotifyOpen(false);
        setImporting({ path, preview });
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const onZip = async () => {
    setError("");

    setBusy(true);

    try {
      const path = await file(["zip"]);

      if (path) setArchive(await command("preview_archive", { path, limits }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const done = async (message: string) => {
    setNotice(message);

    await reload();
  };

  const organize = (id: number | null) => {
    setOrgPlaylist(id);

    setPage("organize");
  };

  const activePlaylist = data.playlists.find((p) => p.id === active);
  const missing = entries.filter((e) => e.status === "missing");

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Espace de travail">
        <div className="brand">
          <span className="brand-icon">
            <AudioLines size={23} />
          </span>

          <div>
            DJ Library<span>ASSISTANT</span>
          </div>
        </div>

        <nav aria-label="Navigation principale">
          {nav.map((n) => (
            <button
              key={n.id}

              className={`nav-item ${page === n.id ? "active" : ""}`}

              onClick={() => setPage(n.id)}

              aria-current={page === n.id ? "page" : undefined}
            >
              <n.icon size={18} />

              <span>{n.label}</span>

              {n.id === "library" && data.tracks.length > 0 && (
                <span className="nav-count" aria-hidden="true">
                  {data.tracks.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-version">VERSION {version || "—"}</div>
        </div>
      </aside>

      <div className="workspace">
        <main>
          <div className="notifications" aria-live="polite">
            {!native && (
              <div className="notice">
                <TriangleAlert size={17} />

                <span>
                  Aperçu dans le navigateur. Lancez l’application Windows avec{" "}
                  <code>npm run desktop</code> pour utiliser les fichiers
                  locaux.
                </span>
              </div>
            )}

            {error && (
              <div className="alert" role="alert">
                <TriangleAlert size={18} />

                <span>{error}</span>

                <Button
                  variant="ghost"

                  onClick={() => setError("")}

                  aria-label="Fermer l’erreur"
                >
                  <X size={16} />
                </Button>
              </div>
            )}

            {notice && (
              <div className="notice">
                <Check size={16} />

                <span>{notice}</span>

                <Button
                  variant="ghost"

                  onClick={() => setNotice("")}

                  aria-label="Fermer la notification"
                >
                  <X size={15} />
                </Button>
              </div>
            )}

            {busy && (
              <div className="notice" role="status">
                Lecture du fichier local…
              </div>
            )}
          </div>

          {progress.running && (
            <div className="scan-panel" role="status">
              <RefreshCw size={18} className="spin" />

              <div>
                <strong>{progress.phase}</strong>

                <small className="truncate" title={progress.current}>
                  {progress.total
                    ? `${progress.processed} / ${progress.total} fichiers · ${progress.cached} en cache · ${progress.errors} erreurs`
                    : "Recherche des fichiers audio…"}
                </small>

                <progress
                  max={progress.total || 1}

                  value={progress.total ? progress.processed : undefined}
                />
              </div>

              <Button
                size="small"

                onClick={() =>
                  void command("cancel_scan", undefined).catch(fail)
                }
              >
                Annuler
              </Button>
            </div>
          )}

          {page === "library" && (
            <Library
              tracks={data.tracks}

              selected={selected}

              setSelected={setSelected}

              onScan={() => void onScan()}

              onZip={() => void onZip()}

              onOrganize={() => organize(null)}

              scanning={progress.running || busy}
            />
          )}

          <div hidden={page !== "playlists"}>
            <PreparationWorkspace
              stage={preparationStage}
              onStage={(stage) => {
                setPreparationStage(stage);
              }}
              name={activePlaylist?.name || ""}
              total={entries.length}
              present={entries.filter((e) => e.status === "reliable").length}
              review={entries.filter((e) => e.status === "review").length}
              missing={missing.length}
              onImport={() => void onImport()}
              onCreate={() => {
                setSpotifyOpen(false);
                setImporting(null);
                setEditing(null);
                setComposing(true);
                setPreparationStage("playlist");
              }}
              onSpotify={openSpotify}
              spotifyLinked={spotifyLinked}
              onScan={() => void onScan()}
              imports={
                <>
                  {" "}
                  {(composing || !data.playlists.length) &&
                    !spotifyOpen &&
                    !importing && (
                      <WishlistComposer
                        key={editing ?? "new"}
                        playlist={data.playlists.find((p) => p.id === editing)}
                        entries={editing === active ? entries : []}
                        onCancel={() => setComposing(false)}
                        onSaved={async (id) => {
                          setActive(id);
                          setComposing(false);
                          setEditing(null);
                          await done(
                            "Playlist enregistrée. Passez à Compléter pour trouver les fichiers.",
                          );
                        }}
                      />
                    )}
                  {spotifyOpen && (
                    <SpotifyDialog
                      embedded
                      onClose={() => setSpotifyOpen(false)}

                      onImported={async (id, message) => {
                        setActive(id);

                        setPage("playlists");
                        setPreparationStage("playlist");

                        await done(message);
                      }}
                    />
                  )}
                  {importing && (
                    <ImportDialog
                      embedded
                      {...importing}

                      onClose={() => setImporting(null)}

                      onError={fail}

                      onImported={async (id, message) => {
                        setActive(id);

                        setPage("playlists");
                        setPreparationStage("playlist");

                        await done(message);
                      }}
                    />
                  )}
                </>
              }
              playlist={
                <div
                  hidden={
                    composing ||
                    !data.playlists.length ||
                    spotifyOpen ||
                    !!importing
                  }
                >
                  {activePlaylist && (
                    <div className="playlist-actions">
                      {activePlaylist.source.startsWith("wishlist:") && (
                        <Button
                          size="small"
                          disabled={loadingEntries}
                          onClick={() => {
                            setEditing(active);
                            setComposing(true);
                          }}
                        >
                          Modifier les titres
                        </Button>
                      )}
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => setDeleting(true)}
                      >
                        Supprimer la playlist
                      </Button>
                    </div>
                  )}
                  <Playlists
                    embedded
                    playlists={data.playlists}

                    active={active}

                    setActive={setActive}

                    entries={entries}

                    loading={loadingEntries}

                    tracks={data.tracks}

                    onImport={() => void onImport()}
                    onSoulseek={() => {
                      setPreparationStage("complete");
                    }}

                    onSpotify={openSpotify}

                    onDecision={async (entryId, trackId) => {
                      try {
                        await command("save_decision", { entryId, trackId });

                        await loadEntries();
                      } catch (e) {
                        fail(e);

                        throw e;
                      }
                    }}

                    onBulk={async (decisions) => {
                      try {
                        const n = await command("save_decisions", {
                          decisions,
                        });

                        setNotice(
                          `${n} correspondance(s) validée(s). Modifiables avec « Vérifier ».`,
                        );

                        await loadEntries();
                      } catch (e) {
                        fail(e);
                      }
                    }}

                    onReset={async (entryId) => {
                      try {
                        await command("reset_decision", { entryId });

                        await loadEntries();
                      } catch (e) {
                        fail(e);

                        throw e;
                      }
                    }}

                    onOrganize={() => setPreparationStage("export")}
                  />
                </div>
              }
              completion={
                <>
                  <div className="segmented source-tabs" role="tablist">
                    {(
                      [
                        { id: "shops", label: "Boutiques" },
                        { id: "soulseek", label: "Soulseek" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        role="tab"
                        aria-selected={source === t.id}
                        className={source === t.id ? "active" : ""}
                        onClick={() => setSource(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {source === "shops" && (
                    <Shops
                      missing={missing}
                      watching={watching}
                      onAccount={() => setPage("account")}
                      onError={fail}
                    />
                  )}
                  <SoulseekDialog
                    embedded
                    open={
                      page === "playlists" &&
                      preparationStage === "complete" &&
                      source === "soulseek"
                    }
                    playlistId={active}
                    entries={entries}
                    onClose={() => setPreparationStage("playlist")}
                    onImported={reload}
                  />
                </>
              }
              exporter={
                <Organizer
                  embedded
                  key={active ?? "empty"}
                  tracks={data.tracks}
                  selected={selected}
                  playlists={data.playlists}
                  initialPlaylist={active}
                  onError={fail}
                  onDone={done}
                />
              }
            />
          </div>

          {page === "organize" && (
            <Organizer
              key={orgPlaylist ?? "selection"}

              tracks={data.tracks}

              selected={selected}

              playlists={data.playlists}

              initialPlaylist={orgPlaylist}

              onError={fail}

              onDone={done}
            />
          )}

          {page === "account" && (
            <AccountPage
              key={account ? "ready" : "loading"}
              account={account}
              onChanged={loadAccount}
              onError={fail}
              onSpotify={openSpotify}
              onSoulseek={() => {
                setSource("soulseek");
                setPreparationStage("complete");
                setPage("playlists");
              }}
            />
          )}

          {page === "feedback" && <Feedback onError={fail} />}

          {page === "settings" && (
            <>
              <div className="section-heading">
                <div>
                  <h1>Paramètres</h1>
                </div>

                <Button
                  disabled={checkingUpdates}
                  onClick={() => setUpdateRequest((n) => n + 1)}
                >
                  <RefreshCw size={14} />
                  {checkingUpdates
                    ? "Vérification…"
                    : "Vérifier les mises à jour"}
                </Button>
              </div>

              <div className="settings-grid">
                <section className="panel">
                  <h2>Données et confidentialité</h2>

                  <p>
                    Votre musique reste sur votre PC. Internet sert aux mises à
                    jour, aux remarques, aux suggestions de titres et aux
                    services que vous reliez (Spotify, Soulseek).
                  </p>

                  <label className="field">
                    Base SQLite locale
                    <input
                      readOnly

                      value={
                        data.data_dir
                          ? `${data.data_dir}\\library.sqlite3`
                          : "Disponible dans l’application Windows"
                      }
                    />
                  </label>

                  <p className="footnote">
                    Pour une sauvegarde cohérente, fermez l’application puis
                    copiez l’ensemble de son dossier de données.
                  </p>

                  <Button onClick={() => void reload().catch(fail)}>
                    <RefreshCw size={15} /> Actualiser les données
                  </Button>
                </section>

                <details className="panel">
                  <summary>Limites de sécurité ZIP</summary>

                  <p>
                    Appliquées à l’ensemble de l’archive, avant extraction des
                    fichiers audio.
                  </p>

                  <div className="form-grid">
                    {[
                      {
                        key: "max_files",

                        label: "Nombre maximal d’entrées",

                        unit: 1,

                        min: 1,

                        max: 100000,
                      },

                      {
                        key: "max_total",

                        label: "Taille totale maximale (Gio)",

                        unit: 1024 ** 3,

                        min: 1,

                        max: 64,
                      },

                      {
                        key: "max_file",

                        label: "Taille par fichier (Mio)",

                        unit: 1024 ** 2,

                        min: 1,

                        max: 8192,
                      },

                      {
                        key: "max_ratio",

                        label: "Ratio maximal de compression",

                        unit: 1,

                        min: 1,

                        max: 1000,
                      },
                    ].map((f) => (
                      <label className="field" key={f.key}>
                        {f.label}

                        <input
                          type="number"

                          min={f.min}

                          max={f.max}

                          value={limits[f.key as keyof Limits] / f.unit}

                          onChange={(e) => {
                            const n = Number(e.target.value);

                            if (Number.isFinite(n) && n >= f.min && n <= f.max)
                              setLimits({
                                ...limits,

                                [f.key]: Math.round(n * f.unit),
                              });
                          }}
                        />
                      </label>
                    ))}
                  </div>

                  <small>
                    Limites de cette session. Valeurs réinitialisées au prochain
                    lancement.
                  </small>
                </details>

                <details className="panel">
                  <summary>Journal des opérations</summary>

                  <div
                    className="settings-log"
                    tabIndex={0}
                    aria-label="Journal des opérations"
                  >
                    {data.logs.length ? (
                      data.logs.map((l) => (
                        <div key={l.id}>
                          <small>
                            {l.created_at} UTC · {l.kind}
                          </small>

                          <p>{l.message}</p>
                        </div>
                      ))
                    ) : (
                      <p className="muted">Aucune opération enregistrée.</p>
                    )}
                  </div>
                </details>
              </div>
            </>
          )}
        </main>
      </div>

      {welcome && (
        <Welcome
          onLater={() => setWelcome(false)}
          onDone={async () => {
            await loadAccount();
            setWelcome(false);
            setPage("account");
          }}
        />
      )}

      {deleting && activePlaylist && (
        <Dialog
          title={`Supprimer « ${activePlaylist.name} » ?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            La liste et vos vérifications seront supprimées. Vos fichiers et
            votre bibliothèque ne changent pas.
          </p>
          <div className="dialog-actions">
            <Button onClick={() => setDeleting(false)}>Garder</Button>
            <Button variant="danger" onClick={() => void removePlaylist()}>
              Supprimer
            </Button>
          </div>
        </Dialog>
      )}

      <UpdateDialog
        blocked={progress.running}
        request={updateRequest}
        onResult={setNotice}
        onChecking={setCheckingUpdates}
      />

      {archive && (
        <ArchiveDialog
          plan={archive}

          onClose={() => setArchive(null)}

          onError={fail}

          onDone={done}
        />
      )}
    </div>
  );
}
