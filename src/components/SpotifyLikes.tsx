import { useState, useRef, useEffect } from "react";
import { command } from "../api";
import type { Wanted } from "../types";
import { Button } from "./ui/button";

export function SpotifyLikes({
  onSaved,
  onPlaylists,
}: {
  onSaved: (id: number, message: string) => Promise<void>;
  onPlaylists: () => void;
}) {
  const [likes, setLikes] = useState<Wanted[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [name, setName] = useState("Mes likes pour le prochain set");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stop = useRef(false);
  const [loadingAll, setLoadingAll] = useState(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const loadAll = async () => {
    setBusy(true);
    setLoadingAll(true);
    setError("");
    stop.current = false;
    let offset = next;
    try {
      while (offset !== null && !stop.current) {
        const r = await command("spotify_liked", { force: false, offset });
        if (stop.current) break;
        setLikes((p) => [...(p ?? []), ...r.items]);
        setNext(r.next_offset);
        setTotal(r.total);
        offset = r.next_offset;
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setLoadingAll(false);
    }
  };
  const load = async (force = false, offset = 0) => {
    setBusy(true);
    setError("");
    try {
      const r = await command("spotify_liked", { force, offset });
      setLikes((p) => (offset ? [...(p ?? []), ...r.items] : r.items));
      setTotal(r.total);
      setNext(r.next_offset);
      if (!offset) setSelected(new Set());
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await command("save_wishlist", {
        id: null,
        name,
        wanted: (likes ?? []).filter((_, i) => selected.has(i)),
      });
      await onSaved(
        r.playlist_id,
        `${r.count} titres souhaités ajoutés depuis vos likes Spotify.`,
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p>
        Choisissez les morceaux à ajouter à votre playlist de souhaits. Aucun
        fichier audio n’est nécessaire.
      </p>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!likes ? (
        <div className="dialog-actions">
          <Button disabled={busy} onClick={onPlaylists}>
            Mes playlists Spotify
          </Button>
          <Button disabled={busy} variant="default" onClick={() => void load()}>
            {busy
              ? "Acceptez la connexion dans votre navigateur…"
              : "Se connecter et voir mes likes"}
          </Button>
        </div>
      ) : (
        <>
          <label className="field">
            Nom de la playlist souhaitée
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              disabled={busy}
            />
          </label>
          <label className="field">
            Filtrer les likes chargés
            <input
              placeholder="Titre ou artiste…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <p className="muted">
            {likes.length} titres lisibles chargés sur {total} likes ·{" "}
            {selected.size} sélectionné(s)
          </p>
          <div className="actions">
            <Button
              size="small"
              disabled={busy}
              onClick={() => setSelected(new Set(likes.map((_, i) => i)))}
            >
              Sélectionner les titres chargés
            </Button>
            <Button
              size="small"
              disabled={busy}
              onClick={() => setSelected(new Set())}
            >
              Tout désélectionner
            </Button>
          </div>
          <div
            className="candidate-list"
            tabIndex={0}
            aria-label="Mes morceaux likés Spotify"
          >
            {likes
              .map((w, i) => ({ w, i }))
              .filter(({ w }) =>
                `${w.artist} ${w.title}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map(({ w, i }) => (
                <label className="candidate" key={i}>
                  <input
                    type="checkbox"
                    checked={selected.has(i)}
                    disabled={busy}
                    onChange={() =>
                      setSelected((p) => {
                        const s = new Set(p);
                        if (s.has(i)) s.delete(i);
                        else s.add(i);
                        return s;
                      })
                    }
                  />
                  <span className="truncate">
                    <strong>{w.title}</strong>
                    <small>{w.artist}</small>
                  </span>
                </label>
              ))}
            {!likes.length && <p>Aucun titre liké lisible sur ce compte.</p>}
          </div>
          {next !== null && (
            <div className="actions">
              <Button disabled={busy} onClick={() => void load(false, next)}>
                {busy ? "Chargement…" : "Charger les 50 suivants"}
              </Button>
              <Button disabled={busy} onClick={() => void loadAll()}>
                Charger tous mes likes
              </Button>
              {loadingAll && (
                <Button
                  onClick={() => {
                    stop.current = true;
                  }}
                >
                  Arrêter le chargement
                </Button>
              )}
            </div>
          )}
          <div className="dialog-actions">
            <Button disabled={busy} onClick={() => void load(true)}>
              Changer de compte
            </Button>
            <Button disabled={busy} onClick={onPlaylists}>
              Mes playlists Spotify
            </Button>
            <Button
              variant="default"
              disabled={busy || !selected.size || !name.trim()}
              onClick={() => void save()}
            >
              {busy ? "Chargement…" : `Créer avec ${selected.size} titre(s)`}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
