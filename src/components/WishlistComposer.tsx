import { useRef, useState } from "react";
import { Plus, Trash2, ArrowDown, ArrowUp } from "lucide-react";
import { command } from "../api";
import type { Entry, Playlist, Wanted } from "../types";
import { Button } from "./ui/button";

export function WishlistComposer({
  playlist,
  entries,
  onSaved,
  onCancel,
}: {
  playlist?: Playlist;
  entries: Entry[];
  onSaved: (id: number) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(playlist?.name || "Mon prochain set");
  const [items, setItems] = useState<Wanted[]>(
    playlist
      ? entries.map(({ artist, title, duration, isrc, path }) => ({
          artist,
          title,
          duration,
          isrc,
          path,
        }))
      : [],
  );
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const artistRef = useRef<HTMLInputElement>(null);
  const add = () => {
    if (!artist.trim() || !title.trim()) return;
    setItems((p) => [
      ...p,
      {
        artist: artist.trim(),
        title: title.trim(),
        duration: null,
        isrc: "",
        path: null,
      },
    ]);
    setArtist("");
    setTitle("");
    artistRef.current?.focus();
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await command("save_wishlist", {
        id: playlist?.id ?? null,
        name,
        wanted: items,
      });
      await onSaved(r.playlist_id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="inline-panel wishlist-composer"
      aria-label="Créer ma playlist de souhaits"
    >
      <h2>
        {playlist
          ? "Modifier les titres souhaités"
          : "Créez votre playlist, sans fichiers"}
      </h2>
      <p className="muted">
        Ajoutez les artistes et les titres que vous voulez jouer. Vous les
        chercherez sur Soulseek à l’étape suivante.
      </p>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <label className="field">
        Nom de ma playlist
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          disabled={busy}
        />
      </label>
      <form
        className="wishlist-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="field">
          Artiste
          <input
            ref={artistRef}
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder="Nom de l’artiste"
            maxLength={1000}
            disabled={busy}
          />
        </label>
        <label className="field">
          Titre
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre et version souhaitée"
            maxLength={1000}
            disabled={busy}
          />
        </label>
        <Button
          type="submit"
          disabled={
            busy || !artist.trim() || !title.trim() || items.length >= 10000
          }
        >
          <Plus size={16} />
          Ajouter le titre
        </Button>
      </form>
      <div
        className="wishlist-items"
        tabIndex={0}
        aria-label="Titres de ma playlist"
      >
        {items.map((w, i) => (
          <div className="wishlist-item" key={i}>
            <span className="mono">{i + 1}</span>
            <div className="truncate">
              <strong>{w.title}</strong>
              <small>{w.artist}</small>
            </div>
            <Button
              size="small"
              variant="ghost"
              aria-label={`Monter ${w.title}`}
              disabled={busy || i === 0}
              onClick={() =>
                setItems((p) => {
                  const a = [...p];
                  [a[i - 1], a[i]] = [a[i], a[i - 1]];
                  return a;
                })
              }
            >
              <ArrowUp size={14} />
            </Button>
            <Button
              size="small"
              variant="ghost"
              aria-label={`Descendre ${w.title}`}
              disabled={busy || i === items.length - 1}
              onClick={() =>
                setItems((p) => {
                  const a = [...p];
                  [a[i + 1], a[i]] = [a[i], a[i + 1]];
                  return a;
                })
              }
            >
              <ArrowDown size={14} />
            </Button>
            <Button
              size="small"
              variant="ghost"
              aria-label={`Retirer ${w.title}`}
              disabled={busy}
              onClick={() => setItems((p) => p.filter((_, n) => n !== i))}
            >
              <Trash2 size={14} />
            </Button>
          </div>
        ))}
        {!items.length && (
          <p className="muted">
            Votre liste est vide. Saisissez un artiste et un titre ci-dessus.
          </p>
        )}
      </div>
      {!!artist.trim() && !!title.trim() && (
        <p className="notice">
          Cliquez sur « Ajouter le titre » ou appuyez sur Entrée pour inclure la
          saisie en cours.
        </p>
      )}
      <div className="dialog-actions">
        <span className="muted">{items.length} titre(s) souhaité(s)</span>
        <Button disabled={busy} onClick={onCancel}>
          Annuler
        </Button>
        <Button
          variant="default"
          disabled={
            busy ||
            !name.trim() ||
            !items.length ||
            !!artist.trim() ||
            !!title.trim()
          }
          onClick={() => void save()}
        >
          {busy ? "Enregistrement…" : "Enregistrer ma playlist"}
        </Button>
      </div>
    </section>
  );
}
