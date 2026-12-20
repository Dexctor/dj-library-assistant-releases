import { useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Search } from "lucide-react";
import { command } from "../api";
import type { SpotifyPlaylist } from "../types";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { SpotifyLikes } from "./SpotifyLikes";

export function SpotifyDialog({
  onClose,
  onImported,
  embedded = false,
}: {
  onClose: () => void;
  onImported: (id: number, message: string) => Promise<void>;
  embedded?: boolean;
}) {
  const [list, setList] = useState<SpotifyPlaylist[] | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [importing, setImporting] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const closed = useRef(false);
  const [likesMode, setLikesMode] = useState(true);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      void command("spotify_cancel", undefined).catch(() => {});
    };
  }, []);

  const connect = async (force: boolean) => {
    setError("");
    setConnecting(true);
    try {
      const result = await command("spotify_playlists", { force });
      if (!closed.current) setList(result);
    } catch (e) {
      if (!closed.current) {
        setList(null);
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (!closed.current) setConnecting(false);
    }
  };

  const choose = async (p: SpotifyPlaylist) => {
    setError("");
    setImporting(p.id);
    try {
      const r = await command("spotify_import", { id: p.id, name: p.name });
      await onImported(
        r.playlist_id,
        `${r.count} titres importés de Spotify · ${r.added} ajoutés · ${r.removed} retirés.`,
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setImporting("");
    }
  };

  const shown = (list ?? []).filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()),
  );

  if (likesMode)
    return (
      <Dialog
        inline={embedded}
        title="Choisir mes likes Spotify"
        wide
        onClose={onClose}
      >
        <SpotifyLikes
          onPlaylists={() => setLikesMode(false)}
          onSaved={async (id, message) => {
            await onImported(id, message);
            onClose();
          }}
        />
      </Dialog>
    );
  return (
    <Dialog
      inline={embedded}
      title="Importer depuis Spotify"
      wide
      onClose={() => !importing && onClose()}
    >
      <Button
        disabled={!!importing || connecting}
        onClick={() => setLikesMode(true)}
      >
        Mes morceaux likés
      </Button>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!list || connecting ? (
        <>
          <p>
            {connecting
              ? "Acceptez la connexion dans votre navigateur, puis revenez ici."
              : "Votre navigateur va s’ouvrir pour vous connecter à Spotify. L’application peut seulement lire vos playlists."}
          </p>
          <p className="muted">
            Spotify donne la liste des titres, pas la musique : l’application
            permet ensuite de les rechercher sur Soulseek.
          </p>
          <div className="dialog-actions">
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="default"
              disabled={connecting}
              onClick={() => void connect(false)}
            >
              {connecting ? (
                <RefreshCw size={15} className="spin" />
              ) : (
                <ExternalLink size={15} />
              )}
              {connecting ? "En attente de Spotify…" : "Se connecter à Spotify"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <label className="search">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une playlist…"
              aria-label="Rechercher une playlist Spotify"
            />
          </label>
          <div className="candidate-list">
            {shown.map((p) => (
              <div className="candidate spotify-row" key={p.id}>
                <span className="truncate">
                  <strong>{p.name}</strong>
                  <small>
                    {p.readable
                      ? `${p.count} titre${p.count > 1 ? "s" : ""}`
                      : "Playlist d’un autre compte : copiez ses titres dans une playlist à vous"}
                  </small>
                </span>
                <Button
                  size="small"
                  variant="default"
                  disabled={!p.readable || !p.count || !!importing}
                  onClick={() => void choose(p)}
                  aria-label={`Importer ${p.name}`}
                >
                  {importing === p.id ? "Import…" : "Importer"}
                </Button>
              </div>
            ))}
            {!shown.length && (
              <p className="muted">
                {list.length
                  ? "Aucune playlist avec ce nom."
                  : "Aucune playlist sur ce compte Spotify."}
              </p>
            )}
          </div>
          <div className="dialog-actions">
            <Button disabled={!!importing} onClick={() => void connect(true)}>
              Changer de compte
            </Button>
            <Button disabled={!!importing} onClick={onClose}>
              Fermer
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
