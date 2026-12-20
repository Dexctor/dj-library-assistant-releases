import { useEffect, useMemo, useRef, useState } from "react";
import {
  ListMusic,
  Upload,
  Check,
  TriangleAlert,
  Minus,
  ArrowUpRight,
  Search,
  RotateCcw,
  CheckCheck,
  SkipForward,
  Download,
} from "lucide-react";
import type { Entry, Playlist, Track } from "../types";
import { duration, filename } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { VirtualList } from "./VirtualList";

const statusLabel = (s: string) =>
  s === "reliable" ? "Présent" : s === "review" ? "À vérifier" : "Manquant";

export function Playlists({
  playlists,
  active,
  setActive,
  entries,
  loading,
  tracks,
  onImport,
  onSpotify,
  onSoulseek,
  onDecision,
  onBulk,
  onReset,
  onOrganize,
  embedded = false,
}: {
  playlists: Playlist[];
  active: number | null;
  setActive: (id: number) => void;
  entries: Entry[];
  loading: boolean;
  tracks: Track[];
  onImport: () => void;
  onSpotify?: () => void;
  onSoulseek: () => void;
  onDecision: (entry: number, track: number | null) => Promise<void>;
  onBulk: (decisions: [number, number | null][]) => Promise<void>;
  onReset: (entry: number) => Promise<void>;
  onOrganize: () => void;
  embedded?: boolean;
}) {
  const [filter, setFilter] = useState("all");
  const [review, setReview] = useState<Entry | null>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setReview(null);
    setFilter("all");
  }, [active]);

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const filtered = useMemo(
    () => entries.filter((e) => filter === "all" || e.status === filter),
    [entries, filter],
  );
  const counts = useMemo(() => {
    const c = { reliable: 0, review: 0, missing: 0 };
    entries.forEach((e) => c[e.status as keyof typeof c]++);
    return c;
  }, [entries]);
  // Titres « à vérifier » non tranchés dont le meilleur candidat peut être accepté d'un clic.
  const acceptable = useMemo(
    () =>
      entries.filter(
        (e) => e.status === "review" && !e.manual && e.candidates.length > 0,
      ),
    [entries],
  );

  const candidates = useMemo(() => {
    if (search) {
      const q = search.toLowerCase();
      return tracks
        .filter(
          (t) =>
            !t.error &&
            `${t.artist} ${t.title} ${t.path}`.toLowerCase().includes(q),
        )
        .slice(0, 60);
    }
    return (review?.candidates || [])
      .map((c) => byId.get(c.track_id))
      .filter((t): t is Track => !!t);
  }, [search, tracks, review, byId]);

  const open = (e: Entry) => {
    setReview(e);
    setChosen(e.track_id ?? e.candidates[0]?.track_id ?? null);
    setSearch("");
    setDecisionError("");
  };

  // Prochain titre de même statut (à vérifier, manquant…) après celui en cours.
  const nextAfter = (current: Entry) => {
    const queue = filtered.filter((e) => e.status === current.status);
    const i = queue.findIndex((e) => e.id === current.id);
    return queue.slice(i + 1).find((e) => e.id !== current.id) ?? null;
  };

  const goNext = () => {
    if (!review) return;
    const next = nextAfter(review);
    if (next) open(next);
    else setReview(null);
  };

  const decide = async (id: number | null) => {
    if (!review || busy) return;
    const next = nextAfter(review);
    setBusy(true);
    setDecisionError("");
    try {
      await onDecision(review.id, id);
      if (next) open(next);
      else setReview(null);
    } catch (e) {
      setDecisionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const acceptAll = async () => {
    if (!acceptable.length || busy) return;
    setBusy(true);
    try {
      await onBulk(acceptable.map((e) => [e.id, e.candidates[0].track_id]));
    } finally {
      setBusy(false);
    }
  };

  // Raccourcis clavier dans la fenêtre de vérification.
  useEffect(() => {
    if (!review) return;
    const onKey = (ev: KeyboardEvent) => {
      if (
        embedded &&
        !searchRef.current
          ?.closest(".inline-panel")
          ?.contains(document.activeElement)
      )
        return;
      const typing = document.activeElement === searchRef.current;
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (!busy) setReview(null);
      } else if (ev.key === "Enter" && chosen !== null) {
        ev.preventDefault();
        void decide(chosen);
      } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (!candidates.length) return;
        const i = candidates.findIndex((t) => t.id === chosen);
        const n =
          ev.key === "ArrowDown"
            ? Math.min(candidates.length - 1, i + 1)
            : Math.max(0, i - 1);
        setChosen(candidates[n].id);
      } else if (!typing && (ev.key === "m" || ev.key === "M")) {
        ev.preventDefault();
        void decide(null);
      } else if (!typing && (ev.key === "s" || ev.key === "S")) {
        ev.preventDefault();
        goNext();
      } else if (!typing && ev.key === "/") {
        ev.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const remaining = review
    ? filtered.filter((e) => e.status === review.status).length
    : 0;

  useEffect(() => {
    if (review) searchRef.current?.focus();
  }, [review?.id]);
  const reviewPanel = review && (
    <Dialog
      inline={embedded}
      title={`Vérifier la correspondance${remaining > 1 ? ` · ${remaining} restant(s)` : ""}`}
      wide
      onClose={() => !busy && setReview(null)}
    >
      {decisionError && (
        <div className="alert" role="alert">
          {decisionError}
        </div>
      )}
      <div className="review-target">
        <strong>{review.title}</strong>
        <span>
          {review.artist || "Artiste inconnu"} · {duration(review.duration)}
          {" · "}
          <span className={`badge ${review.status}`}>
            {statusLabel(review.status)}
          </span>
        </span>
      </div>
      <ul className="reasons">
        {review.reasons.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <label className="search">
        <Search size={16} />
        <input
          ref={searchRef}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un autre fichier local… ( / )"
          aria-label="Rechercher un fichier pour la correspondance"
        />
      </label>
      <div className="candidate-list">
        {candidates.map((t) => (
          <label
            className={`candidate ${chosen === t.id ? "chosen" : ""}`}
            key={t.id}
          >
            <input
              name="candidate"
              type="radio"
              value={t.id}
              checked={chosen === t.id}
              onChange={() => setChosen(t.id)}
            />
            <span className="truncate">
              <strong>{t.title || filename(t.path)}</strong>
              <small>
                {t.artist || "Artiste inconnu"} · {duration(t.duration)} ·{" "}
                {t.format}
              </small>
              <small className="truncate" title={t.path}>
                {t.path}
              </small>
            </span>
          </label>
        ))}
        {!candidates.length && (
          <p className="muted">
            Aucun candidat. Essayez le nom d’un fichier ou de l’artiste.
          </p>
        )}
      </div>
      <p className="footnote">
        Raccourcis : <kbd>Entrée</kbd> valider · <kbd>↑</kbd>
        <kbd>↓</kbd> choisir · <kbd>M</kbd> manquant · <kbd>S</kbd> passer ·{" "}
        <kbd>/</kbd> rechercher · <kbd>Échap</kbd> fermer
      </p>
      <div className="dialog-actions">
        <Button disabled={busy} onClick={() => void decide(null)}>
          Signaler manquant
        </Button>
        {review.manual && (
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onReset(review.id);
                setReview(null);
              } catch (e) {
                setDecisionError(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <RotateCcw size={14} /> Réinitialiser
          </Button>
        )}
        <Button disabled={busy} onClick={goNext}>
          <SkipForward size={14} /> Passer
        </Button>
        <Button
          variant="default"
          disabled={busy || chosen === null}
          onClick={() => void decide(chosen)}
        >
          <Check size={15} /> Valider et suivant
        </Button>
      </div>
    </Dialog>
  );

  return (
    <div className="playlist-view">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DU SOUHAIT AU FICHIER</p>
          <h1>Mes playlists</h1>
          <p>
            Importez votre sélection, vérifiez les correspondances et préparez
            votre set.
          </p>
        </div>
        <div className="actions">
          <Button onClick={onSoulseek}>
            <Download size={16} />{" "}
            {active === null
              ? "Connecter Soulseek"
              : `Soulseek · ${counts.missing} manquant(s)`}
          </Button>
          {onSpotify && (
            <Button variant="default" onClick={onSpotify}>
              <ListMusic size={16} /> Importer depuis Spotify
            </Button>
          )}
          <Button
            variant={onSpotify ? undefined : "default"}
            onClick={onImport}
          >
            <Upload size={16} /> Importer un fichier
          </Button>
        </div>
      </div>

      {!playlists.length ? (
        <div className="empty">
          <span className="empty-icon">
            <ListMusic size={30} />
          </span>
          <h2>Une sélection, un set à préparer</h2>
          <p>
            Importez un CSV (export Spotify compris) ou une playlist M3U/M3U8.
            <br />
            Les colonnes sont détectées automatiquement.
          </p>
          <Button variant="default" onClick={onImport}>
            <Upload size={16} /> Choisir une playlist
          </Button>
        </div>
      ) : (
        <>
          <div className="playlist-tabs">
            {playlists.map((p) => (
              <button
                key={p.id}
                className={
                  active === p.id ? "playlist-tab active" : "playlist-tab"
                }
                onClick={() => setActive(p.id)}
              >
                <ListMusic size={17} />
                {p.name}
                <span>{p.count}</span>
              </button>
            ))}
          </div>

          <div className="match-overview">
            {(
              [
                { id: "reliable", label: "Présents", icon: Check },
                { id: "review", label: "À vérifier", icon: TriangleAlert },
                { id: "missing", label: "Manquants", icon: Minus },
              ] as const
            ).map((s) => (
              <button
                className={`match-stat ${s.id} ${filter === s.id ? "active" : ""}`}
                key={s.id}
                onClick={() => setFilter(filter === s.id ? "all" : s.id)}
              >
                <s.icon size={18} />
                <strong>{counts[s.id]}</strong>
                <span>{s.label}</span>
              </button>
            ))}
            <Button onClick={onOrganize} disabled={!counts.reliable || loading}>
              Organiser les présents <ArrowUpRight size={16} />
            </Button>
          </div>

          {!loading && counts.review > 0 && (
            <div className="selection-bar">
              <span>
                {counts.review} titre(s) à vérifier
                {acceptable.length > 0 &&
                  ` · ${acceptable.length} avec un candidat proposé`}
              </span>
              {acceptable.length > 0 && (
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() => void acceptAll()}
                  title="Valide le meilleur candidat de chaque titre à vérifier. Modifiable ensuite."
                >
                  <CheckCheck size={14} /> Accepter les {acceptable.length}{" "}
                  meilleurs candidats
                </Button>
              )}
              <Button
                size="small"
                variant="default"
                onClick={() => {
                  const first = entries.find((e) => e.status === "review");
                  if (first) {
                    setFilter("all");
                    open(first);
                  }
                }}
              >
                Vérifier un par un <ArrowUpRight size={14} />
              </Button>
            </div>
          )}

          <div
            className={`review-layout ${embedded && review ? "has-review" : ""}`}
          >
            <div className="review-table">
              {" "}
              {loading ? (
                <p role="status" className="loading-line">
                  Analyse des correspondances locales…
                </p>
              ) : filtered.length ? (
                <VirtualList
                  count={filtered.length}
                  label="Titres de la playlist"
                  header={
                    <div role="row" className="entry-grid">
                      <span role="columnheader">N°</span>
                      <span role="columnheader">MORCEAU RECHERCHÉ</span>
                      <span role="columnheader">CORRESPONDANCE</span>
                      <span role="columnheader">DURÉE</span>
                      <span role="columnheader">ACTION</span>
                    </div>
                  }
                  render={(i) => {
                    const e = filtered[i];
                    const t =
                      e.track_id !== null ? byId.get(e.track_id) : undefined;
                    return (
                      <div className="entry-grid">
                        <span role="cell" className="mono muted">
                          {e.position + 1}
                        </span>
                        <div role="cell" className="truncate">
                          <strong className="block truncate">{e.title}</strong>
                          <small>{e.artist || "Artiste inconnu"}</small>
                        </div>
                        <div
                          role="cell"
                          className="truncate"
                          title={e.reasons.join("\n")}
                        >
                          <span className={`badge ${e.status}`}>
                            {statusLabel(e.status)}
                            {e.manual ? " · manuel" : ""}
                          </span>
                          <small className="truncate">
                            {t ? filename(t.path) : e.reasons[0]}
                          </small>
                        </div>
                        <span role="cell" className="mono muted">
                          {duration(e.duration)}
                        </span>
                        <span role="cell">
                          <Button
                            size="small"
                            variant="ghost"
                            onClick={() => open(e)}
                          >
                            Vérifier <ArrowUpRight size={13} />
                          </Button>
                        </span>
                      </div>
                    );
                  }}
                />
              ) : (
                <div className="empty compact">
                  <h2>Aucun titre dans cette catégorie</h2>
                  <Button onClick={() => setFilter("all")}>
                    Afficher tous les titres
                  </Button>
                </div>
              )}
              <div className="footnote">
                Les remixes, edits et versions live demandent une validation
                quand leur version diffère. Les fichiers sans tags sont reconnus
                par leur nom (« Artiste - Titre »).
              </div>
            </div>
            {embedded && reviewPanel}
          </div>
        </>
      )}

      {!embedded && reviewPanel}
    </div>
  );
}
