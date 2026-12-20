import { useCallback, useEffect, useRef, useState } from "react";

import {
  LayoutDashboard,
  Library as LibraryIcon,
  ListMusic,
  FolderOutput,
  Settings,
  AudioLines,
  HardDrive,
  ArrowUpRight,
  FolderPlus,
  Check,
  Files,
  Copy,
  ShieldCheck,
  X,
  RefreshCw,
  TriangleAlert,
  MessageSquareText,
} from "lucide-react";

import { command, file, native, folders } from "./api";

import type {
  ArchivePreview,
  CsvPreview,
  Entry,
  Limits,
  Page,
  ScanProgress,
  Snapshot,
} from "./types";

import { bytes } from "./lib/utils";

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
import { WishlistComposer } from "./components/WishlistComposer";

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
  { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard },

  { id: "library", label: "Ma bibliothèque", icon: LibraryIcon },

  { id: "playlists", label: "Préparer un set", icon: ListMusic },

  { id: "organize", label: "Organisation", icon: FolderOutput },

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

  const [spotifyReady, setSpotifyReady] = useState(false);

  const [spotifyOpen, setSpotifyOpen] = useState(false);

  const [updateRequest, setUpdateRequest] = useState(0);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  useEffect(() => {
    if (!native) return;

    void getVersion().then(setVersion);

    void command("spotify_configured", undefined)
      .then(setSpotifyReady)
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

  const identified = data.tracks.filter(
    (t) => !t.error && t.title && t.artist,
  ).length;

  const hashes = new Map<string, number>();

  data.tracks.forEach((t) => {
    if (t.hash) hashes.set(t.hash, (hashes.get(t.hash) || 0) + 1);
  });

  const duplicates = [...hashes.values()].reduce(
    (n, v) => n + Math.max(0, v - 1),

    0,
  );

  const errors = data.tracks.filter((t) => t.error).length;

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

        <p className="nav-label">ESPACE DE TRAVAIL</p>

        <nav aria-label="Navigation principale">
          {nav
            .filter((n) => ["playlists", "library", "settings"].includes(n.id))
            .sort(
              (a, b) =>
                ["playlists", "library", "settings"].indexOf(a.id) -
                ["playlists", "library", "settings"].indexOf(b.id),
            )
            .map((n) => (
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
        <details className="advanced-navigation">
          <summary>Outils avancés</summary>
          <nav aria-label="Outils avancés">
            {" "}
            {nav
              .filter(
                (n) => !["playlists", "library", "settings"].includes(n.id),
              )
              .map((n) => (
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
        </details>

        <div className="sidebar-bottom">
          <div className="local-status">
            <span className="status-dot" />
            Musique 100 % locale <ShieldCheck size={14} />
          </div>

          <p>Votre musique reste sur votre PC.</p>

          <div className="sidebar-version">
            VERSION {version || "—"} <span>GRATUIT</span>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            Espace de travail <span>/</span>
            <strong>{nav.find((n) => n.id === page)?.label}</strong>
          </div>

          <Button
            size="small"
            disabled={checkingUpdates}
            onClick={() => setUpdateRequest((n) => n + 1)}
          >
            <RefreshCw size={14} />
            {checkingUpdates ? "Vérification…" : "Vérifier les mises à jour"}
          </Button>
          <span className="local-pill">
            <HardDrive size={13} /> Bibliothèque locale
          </span>
        </header>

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

          {page === "dashboard" && (
            <>
              <div className="section-heading">
                <div>
                  <p className="eyebrow">MOINS DE TRI. PLUS DE MUSIQUE.</p>

                  <h1>Votre bibliothèque, prête à jouer.</h1>

                  <p>
                    Tout ce qu’il faut pour préparer votre prochain set, en
                    local.
                  </p>
                </div>

                <Button
                  variant="default"

                  onClick={() => void onScan()}

                  disabled={progress.running}
                >
                  <FolderPlus size={17} /> Ajouter des dossiers
                </Button>
              </div>

              <div className="stats-grid">
                {[
                  {
                    label: "Fichiers musicaux",

                    value: data.tracks.length,

                    detail: bytes(data.tracks.reduce((s, t) => s + t.size, 0)),

                    icon: Files,
                  },

                  {
                    label: "Morceaux identifiés",

                    value: identified,

                    detail: "Artiste et titre renseignés",

                    icon: AudioLines,
                  },

                  {
                    label: "Doublons confirmés",

                    value: duplicates,

                    detail: "Empreintes calculées lors des exports",

                    icon: Copy,
                  },

                  {
                    label: "Playlists",

                    value: data.playlists.length,

                    detail: "Sélections enregistrées sur ce PC",

                    icon: ListMusic,
                  },
                ].map((s) => (
                  <div className="stat" key={s.label}>
                    <div className="stat-label">
                      {s.label}

                      <s.icon size={17} />
                    </div>

                    <strong>{s.value.toLocaleString("fr-FR")}</strong>

                    <small>{s.detail}</small>
                  </div>
                ))}
              </div>

              <div className="dashboard-grid">
                <section className="panel preparation">
                  <div className="panel-title">
                    <span className="tiny-accent" />

                    <h2>Préparer votre prochain set</h2>

                    <span className="badge neutral">3 étapes</span>
                  </div>

                  {[
                    {
                      n: "01",

                      title: "Rassemblez votre musique",

                      desc: "Scannez vos dossiers et retrouvez les vraies métadonnées de vos fichiers.",

                      action: "Ajouter mes dossiers",

                      click: () => void onScan(),

                      disabled: progress.running,
                    },

                    {
                      n: "02",

                      title: "Retrouvez les titres de vos playlists",

                      desc: "Importez un CSV ou un M3U et vérifiez les correspondances locales.",

                      action: "Importer une playlist",

                      click: () =>
                        spotifyReady ? setPage("playlists") : void onImport(),

                      disabled: busy,
                    },

                    {
                      n: "03",

                      title: "Exportez une bibliothèque organisée",

                      desc: "Vérifiez l’aperçu, créez les copies et emportez votre playlist M3U8.",

                      action: "Préparer un export",

                      click: () => organize(active),

                      disabled: false,
                    },
                  ].map((s) => (
                    <div className="prep-step" key={s.n}>
                      <span className="step-number">{s.n}</span>

                      <div>
                        <h3>{s.title}</h3>

                        <p>{s.desc}</p>

                        <Button
                          variant="ghost"

                          size="small"

                          onClick={s.click}

                          disabled={s.disabled}
                        >
                          {s.action}

                          <ArrowUpRight size={14} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </section>

                <section className="panel activity">
                  <div className="panel-title">
                    <h2>Activité récente</h2>

                    <span className="status-dot" />
                  </div>

                  {data.logs.length ? (
                    <div
                      className="activity-list"
                      tabIndex={0}
                      aria-label="Activité récente"
                    >
                      {data.logs.slice(0, 6).map((l) => (
                        <div key={l.id}>
                          <span className="activity-dot" />

                          <div>
                            <p>{l.message}</p>

                            <small>
                              {l.created_at} UTC · {l.kind}
                            </small>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="activity-empty">
                      <span className="line-icon">
                        <HardDrive size={28} />
                      </span>

                      <h3>Votre espace est prêt</h3>

                      <p>Vos scans, imports et exports apparaîtront ici.</p>
                    </div>
                  )}

                  <div className="activity-foot">
                    <ShieldCheck size={15} /> Historique enregistré sur cet
                    ordinateur
                  </div>
                </section>
              </div>

              <div className="integrity-strip">
                <ShieldCheck size={19} />

                <div>
                  <strong>Vos fichiers d’origine sont préservés.</strong>

                  <span>
                    Les exports créent des copies et vérifient leur intégrité.
                    Aucun compte ni abonnement.
                  </span>
                </div>

                {errors > 0 && (
                  <Button onClick={() => setPage("library")}>
                    {errors} fichier(s) à examiner <ArrowUpRight size={15} />
                  </Button>
                )}
              </div>
            </>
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
              name={data.playlists.find((p) => p.id === active)?.name || ""}
              total={entries.length}
              present={entries.filter((e) => e.status === "reliable").length}
              review={entries.filter((e) => e.status === "review").length}
              missing={entries.filter((e) => e.status === "missing").length}
              onImport={() => void onImport()}
              onCreate={() => {
                setSpotifyOpen(false);
                setImporting(null);
                setEditing(null);
                setComposing(true);
                setPreparationStage("playlist");
              }}
              onSpotify={() => {
                setComposing(false);
                setImporting(null);
                setSpotifyOpen(true);
                setPreparationStage("playlist");
              }}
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
                            "Playlist enregistrée. Passez à Compléter pour chercher les titres sur Soulseek.",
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
                  {data.playlists
                    .find((p) => p.id === active)
                    ?.source.startsWith("wishlist:") && (
                    <Button
                      disabled={loadingEntries}
                      onClick={() => {
                        setEditing(active);
                        setComposing(true);
                      }}
                    >
                      Modifier les titres de cette playlist
                    </Button>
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

                    onSpotify={
                      spotifyReady ? () => setSpotifyOpen(true) : undefined
                    }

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
                <SoulseekDialog
                  embedded
                  open={page === "playlists" && preparationStage === "complete"}
                  playlistId={active}
                  entries={entries}
                  onClose={() => setPreparationStage("playlist")}
                  onImported={reload}
                />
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

          {page === "feedback" && <Feedback onError={fail} />}

          {page === "settings" && (
            <>
              <div className="section-heading">
                <div>
                  <p className="eyebrow">VOTRE POSTE DE TRAVAIL</p>

                  <h1>Paramètres</h1>

                  <p>
                    Des données locales, des limites explicites et aucun
                    abonnement.
                  </p>
                </div>
              </div>

              <div className="settings-grid">
                <section className="panel">
                  <h2>Données et confidentialité</h2>

                  <p>
                    Votre musique reste sur votre PC. Internet sert seulement à
                    vérifier les mises à jour, envoyer vos remarques et lire vos
                    playlists Spotify si vous vous y connectez.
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

                <section className="panel">
                  <h2>Limites de sécurité ZIP</h2>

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
                </section>

                <section className="panel">
                  <h2>Intégrations</h2>

                  <p>
                    Playlists : Spotify
                    {spotifyReady ? "" : " (par fichier CSV)"}, CSV, M3U et
                    M3U8. BPM/tonalité et exports propriétaires ne sont pas
                    encore disponibles.
                  </p>
                </section>

                <section className="panel">
                  <h2>Journal des opérations</h2>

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
                </section>
              </div>
            </>
          )}
        </main>

        <footer className="workspace-footer">
          <span>
            <span className="status-dot" />
            Traitement local · Originaux préservés
          </span>

          <span>
            DJ Library Assistant{" "}
            <span className="muted">/ {version || "—"}</span>
          </span>
        </footer>
      </div>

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
