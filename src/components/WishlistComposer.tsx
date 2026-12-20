import { useRef, useState, useEffect, useId, type KeyboardEvent } from "react";
import { Plus, Trash2, ArrowDown, ArrowUp } from "lucide-react";
import { command } from "../api";
import type { Entry, Playlist, Wanted } from "../types";
import { Button } from "./ui/button";
type Suggestion = Wanted & { id: string; detail: string };
type Draft = { name: string; items: Wanted[] };

const draftKey = (id?: number) => `djla-draft-${id ?? "new"}`;
function readDraft(id?: number): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(id)) || "null");
    return d && typeof d.name === "string" && Array.isArray(d.items) ? d : null;
  } catch {
    return null;
  }
}
export function clearDraft(id?: number) {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    /* brouillon facultatif */
  }
}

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
  const [saved] = useState<Draft>(() => ({
    name: playlist?.name || "Mon prochain set",
    items: playlist
      ? entries.map(({ artist, title, duration, isrc, path }) => ({
          artist,
          title,
          duration,
          isrc,
          path,
        }))
      : [],
  }));
  const [draft] = useState(() => readDraft(playlist?.id));
  const [name, setName] = useState((draft ?? saved).name);
  const [items, setItems] = useState<Wanted[]>((draft ?? saved).items);
  const changed = name !== saved.name || items !== saved.items;
  // Chaque modification est gardée : changer d'écran ou fermer l'app ne perd rien.
  useEffect(() => {
    if (!changed) {
      clearDraft(playlist?.id);
      return;
    }
    try {
      localStorage.setItem(
        draftKey(playlist?.id),
        JSON.stringify({ name, items }),
      );
    } catch {
      /* brouillon facultatif */
    }
  }, [name, items, changed, playlist?.id]);
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const artistRef = useRef<HTMLInputElement>(null);
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(() => {
    try {
      return localStorage.getItem("djla-music-suggestions") !== "off";
    } catch {
      return true;
    }
  });
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [searched, setSearched] = useState(false);
  const [suggestionError, setSuggestionError] = useState("");
  const [addedMessage, setAddedMessage] = useState("");
  const [focused, setFocused] = useState<"artist" | "title" | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const listId = useId();
  const canSuggest = artist.trim().length + title.trim().length >= 3;
  const showSuggestions =
    suggestionsEnabled && canSuggest && !!focused && !dismissed;
  useEffect(() => {
    let cancelled = false;
    let started = false;
    setSuggestions([]);
    setSuggestionError("");
    setActiveSuggestion(-1);
    setSuggesting(false);
    setSearched(false);
    if (!suggestionsEnabled || !canSuggest) return;
    const timer = setTimeout(() => {
      started = true;
      setSuggesting(true);
      void command("music_suggestions", { artist, title })
        .then((result) => {
          if (!cancelled) {
            setSuggestions(result);
            setSearched(true);
          }
        })
        .catch((e) => {
          if (!cancelled) setSuggestionError(String(e));
        })
        .finally(() => {
          if (!cancelled) setSuggesting(false);
        });
    }, 750);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (started)
        void command("cancel_music_suggestions", undefined).catch(() => {});
    };
  }, [artist, title, suggestionsEnabled, canSuggest]);
  const appendItem = (wanted: Wanted) => {
    if (busy || items.length >= 10000) return;
    setItems((p) => (p.length < 10000 ? [...p, wanted] : p));
    setArtist("");
    setTitle("");
    setDismissed(false);
    setActiveSuggestion(-1);
    setAddedMessage(`Ajouté : ${wanted.title} — ${wanted.artist}`);
    artistRef.current?.focus();
  };
  const chooseSuggestion = (s: Suggestion) => {
    appendItem({
      artist: s.artist,
      title: s.title,
      duration: s.duration,
      isrc: s.isrc,
      path: null,
    });
  };
  const suggestionKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || !showSuggestions) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setDismissed(true);
    } else if (
      suggestions.length &&
      (e.key === "ArrowDown" || e.key === "ArrowUp")
    ) {
      e.preventDefault();
      setActiveSuggestion((i) =>
        e.key === "ArrowDown"
          ? Math.min(i + 1, suggestions.length - 1)
          : Math.max(0, i - 1),
      );
    } else if (
      e.key === "Enter" &&
      activeSuggestion >= 0 &&
      suggestions[activeSuggestion]
    ) {
      e.preventDefault();
      chooseSuggestion(suggestions[activeSuggestion]);
    }
  };
  const add = () => {
    if (!artist.trim() || !title.trim() || items.length >= 10000) return;
    appendItem({
      artist: artist.trim(),
      title: title.trim(),
      duration: null,
      isrc: "",
      path: null,
    });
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
      clearDraft(playlist?.id);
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
      <h2>{playlist ? "Modifier les titres" : "Nouvelle playlist"}</h2>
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
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={
              focused === "artist" && showSuggestions && suggestions.length > 0
            }
            aria-controls={listId}
            aria-activedescendant={
              focused === "artist" && showSuggestions && activeSuggestion >= 0
                ? `${listId}-${activeSuggestion}`
                : undefined
            }
            onFocus={() => setFocused("artist")}
            onBlur={() => setFocused(null)}
            onKeyDown={suggestionKeys}
            value={artist}
            onChange={(e) => {
              setArtist(e.target.value);
              setDismissed(false);
            }}
            placeholder="Nom de l’artiste"
            maxLength={1000}
            disabled={busy}
          />
        </label>
        <label className="field">
          Titre
          <input
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={
              focused === "title" && showSuggestions && suggestions.length > 0
            }
            aria-controls={listId}
            aria-activedescendant={
              focused === "title" && showSuggestions && activeSuggestion >= 0
                ? `${listId}-${activeSuggestion}`
                : undefined
            }
            onFocus={() => setFocused("title")}
            onBlur={() => setFocused(null)}
            onKeyDown={suggestionKeys}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDismissed(false);
            }}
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
      <label className="suggestion-setting">
        <input
          type="checkbox"
          checked={suggestionsEnabled}
          onChange={(e) => {
            setSuggestionsEnabled(e.target.checked);
            try {
              localStorage.setItem(
                "djla-music-suggestions",
                e.target.checked ? "on" : "off",
              );
            } catch {
              /* preference only */
            }
          }}
        />
        Suggestions Apple / MusicBrainz · envoie l’artiste et le titre au
        catalogue en ligne
      </label>
      {showSuggestions && (
        <div className="music-suggestions">
          <p className="suggestion-heading" role="status">
            {suggesting
              ? "Recherche de suggestions…"
              : suggestionError ||
                (suggestions.length
                  ? "Choisissez un titre pour l’ajouter directement · ↑ ↓ puis Entrée"
                  : searched
                    ? "Aucune suggestion trouvée. Corrigez la saisie ou ajoutez le titre librement."
                    : "Les suggestions arrivent après une courte pause ; la saisie libre reste disponible.")}
          </p>
          <div
            role="listbox"
            id={listId}
            aria-label="Suggestions de morceaux"
            aria-busy={suggesting}
          >
            {suggestions.map((s, i) => (
              <button
                type="button"
                role="option"
                id={`${listId}-${i}`}
                aria-selected={activeSuggestion === i}
                tabIndex={-1}
                key={s.id}
                disabled={busy || items.length >= 10000}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => chooseSuggestion(s)}
                onMouseEnter={() => setActiveSuggestion(i)}
              >
                <span>
                  <strong>{s.title}</strong>
                  <small>
                    {s.artist}
                    {s.detail ? ` · ${s.detail}` : ""}
                  </small>
                </span>
                <span className="suggestion-use">Ajouter</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!showSuggestions && (
        <div
          id={listId}
          role="listbox"
          aria-label="Suggestions de morceaux"
          hidden
        />
      )}
      {addedMessage && (
        <p className="suggestion-confirmed" role="status">
          {addedMessage}
        </p>
      )}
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
        <span className="muted">
          {items.length} titre(s)
          {changed && " · brouillon gardé automatiquement"}
        </span>
        {changed && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setName(saved.name);
              setItems(saved.items);
            }}
          >
            {playlist ? "Annuler mes modifications" : "Vider le brouillon"}
          </Button>
        )}
        <Button disabled={busy} onClick={onCancel}>
          Fermer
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
