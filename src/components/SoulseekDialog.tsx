import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FolderOpen,
  RefreshCw,
  Search,
  Square,
  X,
} from "lucide-react";
import { command, folders } from "../api";
import type { Entry, SoulseekStatus, SoulseekFile } from "../types";
import { bytes, duration, filename } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

const empty: SoulseekStatus = {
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
const labels: Record<string, string> = {
  preparing: "Mise en file…",
  uncertain: "À vérifier dans slskd",
  queued: "En attente",
  downloading: "Téléchargement",
  finalizing: "Vérification du fichier",
  complete: "Ajouté à la bibliothèque",
  failed: "Échec",
  cancelled: "Annulé",
};
const terminal = (s: string) => ["complete", "failed", "cancelled"].includes(s);
export function SoulseekDialog({
  open,
  playlistId,
  entries,
  onClose,
  onImported,
  embedded = false,
}: {
  open: boolean;
  playlistId: number | null;
  entries: Entry[];
  onClose: () => void;
  onImported: () => Promise<void>;
  embedded?: boolean;
}) {
  const [status, setStatus] = useState(empty);
  const [address, setAddress] = useState("http://127.0.0.1:5030");
  const [key, setKey] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [root, setRoot] = useState("");
  const [server, setServer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [showConnection, setShowConnection] = useState(false);
  const [customSelection, setCustomSelection] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState("");
  const imported = useRef(new Set<string>());
  const previousPlaylist = useRef<number | null>(null);
  const missing = useMemo(
    () => entries.filter((e) => e.status === "missing"),
    [entries],
  );
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : String(e));
  const apply = useCallback(
    async (s: SoulseekStatus) => {
      setStatus(s);
      const ready = s.downloads.filter(
        (d) => d.imported && !imported.current.has(d.token),
      );
      if (ready.length) {
        ready.forEach((d) => imported.current.add(d.token));
        await onImported();
      }
    },
    [onImported],
  );
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (previousPlaylist.current !== playlistId) {
      previousPlaylist.current = playlistId;
      setSelected(new Set(missing.slice(0, 500).map((e) => e.id)));
      setActive(missing[0]?.id ?? null);
      setConfirm(false);
      setChoices({});
    } else {
      setSelected(
        (s) => new Set([...s].filter((id) => missing.some((e) => e.id === id))),
      );
    }
  }, [playlistId, missing]);
  useEffect(() => {
    if (!open) return;
    void command("soulseek_status", undefined)
      .then((s) => applyRef.current(s))
      .catch(fail);
  }, [open]);
  useEffect(() => {
    if (!open && !status.configured) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const local = await command("soulseek_status", undefined);
        if (disposed) return;
        const hasActive = local.downloads.some(
          (d) => !terminal(d.state) && d.state !== "preparing",
        );
        const s =
          local.configured && hasActive
            ? await command("soulseek_refresh", undefined)
            : local;
        if (!disposed) await applyRef.current(s);
      } catch (e) {
        if (!disposed) fail(e);
      }
      if (!disposed) timer = setTimeout(() => void tick(), 3000);
    };
    timer = setTimeout(() => void tick(), 1500);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [open, status.configured]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const connect = () =>
    run(async () => {
      const r = await command("soulseek_connect", {
        address,
        key,
        downloadRoot: root,
      });
      setKey("");
      setServer(
        r.isLoggedIn
          ? `Connecté au réseau Soulseek${r.username ? ` : ${r.username}` : ""}`
          : "slskd répond, mais son compte Soulseek n’est pas connecté. Connectez-le dans slskd avant la recherche.",
      );
      await apply(await command("soulseek_status", undefined));
    });
  const searchIds = customSelection
    ? [...selected]
    : missing.slice(0, 500).map((e) => e.id);
  const start = () =>
    run(async () => {
      if (playlistId === null) return;
      await command("soulseek_start", { playlistId, entryIds: searchIds });
      setChoices({});
      setConfirm(false);
      setMessage(
        "Recherche démarrée. Les titres sont interrogés l’un après l’autre.",
      );
      await apply(await command("soulseek_status", undefined));
    });
  useEffect(() => {
    setActive((current) =>
      missing.some((e) => e.id === current)
        ? current
        : (missing[0]?.id ?? null),
    );
  }, [missing]);
  const results = useMemo(
    () => status.results.filter((f) => f.entry_id === active),
    [status.results, active],
  );
  const chosen = useMemo(
    () =>
      Object.values(choices)
        .map((token) => status.results.find((f) => f.token === token))
        .filter((f): f is SoulseekFile => !!f),
    [choices, status.results],
  );
  const searching = status.progress.running;
  const close = () => {
    setConfirm(false);

    onClose();
  };
  if (!open) return null;
  return (
    <Dialog
      inline={embedded}
      wide
      title="Compléter les morceaux manquants"
      onClose={close}
    >
      <div className="connection-status">
        <span
          className={status.configured ? "badge reliable" : "badge neutral"}
        >
          {status.configured
            ? "Connecteur prêt"
            : "Connexion nécessaire pour rechercher"}
        </span>
        <Button
          size="small"
          variant="ghost"
          onClick={() => setShowConnection((v) => !v)}
        >
          {status.configured
            ? "Réglages de connexion"
            : showConnection
              ? "Masquer"
              : "Connecter Soulseek"}
        </Button>
      </div>
      {(!status.configured || showConnection) && (
        <div className="connection-options">
          {" "}
          <section className="soul-connection">
            {playlistId === null && (
              <p>
                Importez ou sélectionnez une playlist après la connexion pour
                rechercher ses morceaux manquants.
              </p>
            )}
            <h3>Démarrage automatique</h3>
            <p>
              Le connecteur gratuit est téléchargé, installé, configuré et
              connecté automatiquement. Aucun réglage de clé ou de dossier à
              copier.
            </p>
            <div className="form-grid">
              <label className="field">
                Identifiant Soulseek
                <input
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
              <label className="field">
                Mot de passe Soulseek
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            </div>
            <Button
              variant="default"
              disabled={busy || searching || status.queueing}
              onClick={() =>
                void run(async () => {
                  try {
                    const r = await command("soulseek_automatic", {
                      username,
                      password,
                    });
                    setRoot(r.downloadRoot);
                    setMessage(
                      r.server.isLoggedIn
                        ? "Soulseek est prêt."
                        : "Connecteur démarré ; vérifiez la connexion de votre compte si la recherche échoue.",
                    );
                    await apply(await command("soulseek_status", undefined));
                  } finally {
                    setPassword("");
                  }
                })
              }
            >
              {busy
                ? "Installation / connexion en cours…"
                : "Démarrer automatiquement"}
            </Button>
            <small>
              Premier lancement : environ 56 Mo. Mot de passe utilisé uniquement
              pour ce lancement. Si le connecteur tourne déjà, laissez les
              champs vides pour le retrouver.
            </small>
          </section>
          <details className="soul-connection">
            <summary>
              Réglages avancés · connexion manuelle{" "}
              {status.configured ? "· configurée" : ""}
            </summary>
            <label className="field">
              Adresse slskd
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="http://127.0.0.1:5030"
                spellCheck={false}
              />
            </label>
            <label className="field">
              Clé API slskd (conservée uniquement pendant cette session)
              <input
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                spellCheck={false}
              />
            </label>
            <div className="field">
              <span>Dossier downloads configuré dans slskd</span>
              <Button
                onClick={() =>
                  void run(async () => {
                    const [p] = await folders();
                    if (p) setRoot(p);
                  })
                }
              >
                <FolderOpen size={15} />
                {root
                  ? "Changer de dossier"
                  : "Choisir le même dossier que dans slskd"}
              </Button>
              <small className="path-line">
                {root ||
                  "Ce chemin doit correspondre exactement à directories.downloads dans slskd."}
              </small>
            </div>
            <div className="actions">
              <Button
                disabled={busy || searching || status.queueing || !key || !root}
                onClick={connect}
              >
                Tester et connecter
              </Button>
              {status.configured && (
                <Button
                  disabled={busy || searching || status.queueing}
                  onClick={() =>
                    void run(async () => {
                      await command("soulseek_disconnect", undefined);
                      setServer("");
                      await apply(await command("soulseek_status", undefined));
                    })
                  }
                >
                  Oublier la clé de session
                </Button>
              )}
            </div>
            {server && <p role="status">{server}</p>}
            <p className="footnote">
              Installation et configuration : voir SOULSEEK.md dans le dossier
              de livraison. Aucune connexion au réseau n’est faite par DJ
              Assistant sans votre demande ; slskd gère sa propre connexion.
            </p>
          </details>
        </div>
      )}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {status.configured &&
        (!confirm ? (
          <div className="soul-content-grid">
            <section
              className="soul-section"
              aria-labelledby="soul-search-title"
            >
              <h3 id="soul-search-title">Rechercher les manquants</h3>
              <p>
                {missing.length} titre(s) manquant(s) dans cette playlist.
                Jusqu’à 500 titres par recherche. Un résultat n’est jamais une
                garantie de la bonne version.
              </p>
              <details
                open={customSelection}
                className="advanced-options"
                onToggle={(e) => setCustomSelection(e.currentTarget.open)}
              >
                <summary>Choisir certains titres uniquement</summary>{" "}
                <div className="actions">
                  <Button
                    size="small"
                    disabled={searching || busy}
                    onClick={() =>
                      setSelected(
                        new Set(missing.slice(0, 500).map((e) => e.id)),
                      )
                    }
                  >
                    Sélectionner {Math.min(500, missing.length)} titre(s)
                  </Button>
                  <Button
                    size="small"
                    disabled={searching || busy}
                    onClick={() => setSelected(new Set())}
                  >
                    Tout désélectionner
                  </Button>
                </div>
                <div
                  className="soul-wanted"
                  tabIndex={0}
                  aria-label="Titres manquants à rechercher"
                >
                  {missing.map((e) => (
                    <div key={e.id} className="soul-wanted-row">
                      <input
                        type="checkbox"
                        aria-label={`Rechercher ${e.title}`}
                        checked={selected.has(e.id)}
                        disabled={searching || busy}
                        onChange={() =>
                          setSelected((previous) => {
                            const s = new Set(previous);
                            if (s.has(e.id)) s.delete(e.id);
                            else s.add(e.id);
                            return s;
                          })
                        }
                      />
                      <span className="truncate">
                        {e.artist} — {e.title}
                      </span>
                      <button
                        type="button"
                        className={`soul-result-link ${active === e.id ? "active" : ""}`}
                        aria-label={`Résultats pour ${e.title}`}
                        onClick={() => setActive(e.id)}
                      >
                        {
                          status.results.filter((f) => f.entry_id === e.id)
                            .length
                        }{" "}
                        résultat(s)
                      </button>
                    </div>
                  ))}
                  {!missing.length && (
                    <p className="muted">
                      Aucun titre manquant. Les fichiers reçus apparaissent dans
                      la bibliothèque et dans votre playlist après leur
                      vérification.
                    </p>
                  )}
                </div>
              </details>
              <div className="actions">
                <Button
                  variant="default"
                  disabled={
                    !status.configured ||
                    busy ||
                    searching ||
                    status.queueing ||
                    !searchIds.length ||
                    searchIds.length > 500
                  }
                  onClick={start}
                >
                  <Search size={15} /> Rechercher {searchIds.length} titre(s)
                </Button>
                {searching && (
                  <Button
                    onClick={() =>
                      void run(async () => {
                        await command("soulseek_stop", undefined);
                      })
                    }
                  >
                    <Square size={13} /> Arrêter la recherche
                  </Button>
                )}
              </div>
              {status.progress.total > 0 && (
                <div className="soul-progress" role="status">
                  <span>
                    {status.progress.processed} / {status.progress.total}{" "}
                    recherches {searching ? "· en cours" : "· terminées"}
                  </span>
                  <small>{status.progress.current}</small>
                  <progress
                    max={status.progress.total}
                    value={status.progress.processed}
                  />
                </div>
              )}
              {status.progress.error && (
                <div className="alert" role="alert">
                  {status.progress.error}
                </div>
              )}
            </section>
            <section
              className="soul-section"
              aria-labelledby="soul-results-title"
            >
              <h3 id="soul-results-title">Choisir les bonnes versions</h3>
              <p>
                Choisissez un morceau, puis une version. Comparez version,
                durée, format et source. Aucun fichier n’est sélectionné
                automatiquement.
              </p>
              <label className="field">
                Morceau à compléter
                <select
                  value={active ?? ""}
                  onChange={(e) => setActive(Number(e.target.value))}
                >
                  <option value="" disabled>
                    Choisir un titre
                  </option>
                  {missing.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.artist} — {e.title} ·{" "}
                      {status.results.filter((f) => f.entry_id === e.id).length}{" "}
                      résultat(s)
                    </option>
                  ))}
                </select>
              </label>
              <div
                className="soul-results"
                tabIndex={0}
                aria-label="Fichiers trouvés"
              >
                {results.map((f) => (
                  <label
                    className={`candidate ${choices[f.entry_id] === f.token ? "chosen" : ""}`}
                    key={f.token}
                  >
                    <input
                      type="radio"
                      name={`soul-candidate-${f.entry_id}`}
                      checked={choices[f.entry_id] === f.token}
                      onChange={() =>
                        setChoices((previous) => ({
                          ...previous,
                          [f.entry_id]: f.token,
                        }))
                      }
                    />
                    <span className="truncate">
                      <strong>{filename(f.filename)}</strong>
                      <small>
                        {bytes(f.size)} · {duration(f.duration)} ·{" "}
                        {f.bitrate
                          ? `${f.bitrate} kb/s`
                          : "Débit non renseigné"}{" "}
                        ·{" "}
                        {f.free_slot
                          ? "Source disponible"
                          : `${f.queue} en attente`}
                      </small>
                      <small
                        className="truncate"
                        title={`${f.username} : ${f.filename}`}
                      >
                        {f.username} · {f.filename}
                      </small>
                    </span>
                  </label>
                ))}
                {!results.length && (
                  <p className="muted">
                    {searching
                      ? "Recherche en cours…"
                      : "Aucun résultat pour ce titre. Essayez plus tard, ou vérifiez son artiste et son titre."}
                  </p>
                )}
              </div>
              <div className="actions">
                <span className="muted">
                  {chosen.length} fichier(s) choisi(s) ·{" "}
                  {bytes(chosen.reduce((n, f) => n + f.size, 0))}
                </span>
                <Button
                  variant="default"
                  disabled={
                    busy ||
                    searching ||
                    status.queueing ||
                    !chosen.length ||
                    chosen.length > 100
                  }
                  onClick={() => {
                    setConfirm(true);
                  }}
                >
                  Vérifier le lot avant téléchargement
                </Button>
              </div>
            </section>
          </div>
        ) : (
          <section className="soul-section">
            <h3>Confirmer les {chosen.length} téléchargements</h3>
            <p>
              {bytes(chosen.reduce((n, f) => n + f.size, 0))} seront demandés à
              slskd. Chaque fichier utilisera un nouveau sous-dossier dans le
              dossier downloads.
            </p>
            <div className="copy-preview">
              {chosen.map((f) => (
                <div key={f.token}>
                  <strong>{f.title}</strong>
                  <small>
                    {f.username} · {f.filename} · {bytes(f.size)}
                  </small>
                </div>
              ))}
            </div>
            <p className="footnote">
              Confirmez les fichiers choisis ci-dessus. Téléchargez uniquement
              les fichiers pour lesquels vous disposez de l’autorisation
              requise.
            </p>
            <div className="dialog-actions">
              <Button disabled={busy} onClick={() => setConfirm(false)}>
                Retour aux résultats
              </Button>
              <Button
                variant="default"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const n = await command("soulseek_queue", {
                      tokens: chosen.map((f) => f.token),
                      confirmed: true,
                    });
                    setConfirm(false);
                    setChoices({});
                    setMessage(
                      `${n} fichier(s) transmis au connecteur. Consultez le suivi ci-dessous.`,
                    );
                    await apply(await command("soulseek_status", undefined));
                  })
                }
              >
                <Download size={15} /> Confirmer et télécharger le lot
              </Button>
            </div>
          </section>
        ))}
      {status.downloads.length > 0 && (
        <section
          className="soul-section"
          aria-labelledby="soul-transfers-title"
        >
          <div className="soul-section-title">
            <h3 id="soul-transfers-title">Téléchargements</h3>
            <Button
              size="small"
              disabled={busy || !status.configured}
              onClick={() =>
                void run(async () =>
                  apply(await command("soulseek_refresh", undefined)),
                )
              }
            >
              <RefreshCw size={14} /> Actualiser
            </Button>
          </div>
          <div
            className="soul-transfers"
            tabIndex={0}
            aria-label="Transferts Soulseek"
          >
            {status.downloads
              .slice()
              .reverse()
              .map((d) => (
                <div className="soul-transfer" key={d.token}>
                  <div>
                    <strong>{d.title}</strong>
                    <small>
                      {labels[d.state] || d.state} · {bytes(d.bytes)} /{" "}
                      {bytes(d.size)} · {d.username}
                    </small>
                    {!terminal(d.state) && (
                      <progress max={d.size || 1} value={d.bytes} />
                    )}
                    <small className="path-line">{d.folder}</small>
                    {d.error && <p className="soul-error">{d.error}</p>}
                  </div>
                  {!terminal(d.state) && (
                    <Button
                      size="small"
                      disabled={busy || !status.configured}
                      aria-label={`Annuler le transfert ${d.title}`}
                      onClick={() =>
                        void run(async () => {
                          await command("soulseek_cancel", { token: d.token });
                          await apply(
                            await command("soulseek_status", undefined),
                          );
                        })
                      }
                    >
                      <X size={14} />
                    </Button>
                  )}
                </div>
              ))}
          </div>
        </section>
      )}
      <p className="footnote">
        Fermer ce panneau n’arrête pas les transferts de slskd. L’historique est
        conservé sur ce PC ; reconnectez le même connecteur après une
        réouverture. Les fichiers sont ajoutés uniquement après réception
        complète et contrôle de lecture. Spotify Premium ne fournit aucun
        fichier audio à ce connecteur.
      </p>
    </Dialog>
  );
}
