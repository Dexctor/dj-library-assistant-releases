import { useMemo, useState } from "react";
import {
  Search,
  FolderPlus,
  PackageOpen,
  Music2,
  ArrowUpRight,
} from "lucide-react";
import type { Track } from "../types";
import { bytes, duration, filename } from "../lib/utils";
import { Button } from "./ui/button";
import { VirtualList } from "./VirtualList";
export function Library({
  tracks,
  selected,
  setSelected,
  onScan,
  onZip,
  onOrganize,
  scanning,
}: {
  tracks: Track[];
  selected: Set<number>;
  setSelected: (s: Set<number>) => void;
  onScan: () => void;
  onZip: () => void;
  onOrganize: () => void;
  scanning: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const filtered = useMemo(
    () =>
      tracks.filter(
        (t) =>
          (filter === "all" ||
            (filter === "error" && t.error) ||
            (filter === "tags" && !t.error && (!t.title || !t.artist)) ||
            t.format === filter) &&
          `${t.artist} ${t.title} ${t.album} ${t.path}`
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase()),
      ),
    [tracks, query, filter],
  );
  const toggle = (id: number) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setSelected(s);
  };
  const all = filtered.length > 0 && filtered.every((t) => selected.has(t.id));
  return (
    <>
      <div className="section-heading">
        <div>
          <p className="eyebrow">VOTRE COLLECTION LOCALE</p>
          <h1>
            Ma bibliothèque{" "}
            <span className="count">
              {tracks.length.toLocaleString("fr-FR")}
            </span>
          </h1>
          <p>Vos fichiers, leurs métadonnées. Tous réunis au même endroit.</p>
        </div>
        <div className="actions">
          <Button onClick={onZip} disabled={scanning}>
            <PackageOpen size={16} /> Importer un ZIP
          </Button>
          <Button variant="default" onClick={onScan} disabled={scanning}>
            <FolderPlus size={16} /> Ajouter des dossiers
          </Button>
        </div>
      </div>
      <div className="toolbar">
        <label className="search">
          <Search size={17} />
          <input
            aria-label="Rechercher dans la bibliothèque"
            placeholder="Rechercher un titre, un artiste, un album…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>Recherche</kbd>
        </label>
        <select
          aria-label="Filtrer la bibliothèque"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Tous les fichiers</option>
          {["MP3", "WAV", "FLAC", "M4A"].map((f) => (
            <option key={f}>{f}</option>
          ))}
          <option value="tags">Tags incomplets</option>
          <option value="error">Fichiers illisibles</option>
        </select>
      </div>
      {selected.size > 0 && (
        <div className="selection-bar">
          <span>{selected.size} fichier(s) sélectionné(s)</span>
          <Button size="small" onClick={() => setSelected(new Set())}>
            Désélectionner
          </Button>
          <Button size="small" onClick={onOrganize}>
            Organiser la sélection <ArrowUpRight size={14} />
          </Button>
        </div>
      )}
      {filtered.length > 0 ? (
        <VirtualList
          label="Fichiers musicaux"
          count={filtered.length}
          header={
            <div role="row" className="track-grid">
              <span role="columnheader">
                <input
                  type="checkbox"
                  aria-label="Sélectionner tous les résultats"
                  checked={all}
                  onChange={() => {
                    const s = new Set(selected);
                    filtered.forEach((t) =>
                      all ? s.delete(t.id) : s.add(t.id),
                    );
                    setSelected(s);
                  }}
                />
              </span>
              <span role="columnheader">TITRE / ARTISTE</span>
              <span role="columnheader">ALBUM</span>
              <span role="columnheader">FORMAT</span>
              <span role="columnheader">DURÉE</span>
              <span role="columnheader">QUALITÉ</span>
            </div>
          }
          render={(i) => {
            const t = filtered[i];
            return (
              <div
                className={`track-grid ${selected.has(t.id) ? "selected" : ""}`}
              >
                <span role="cell">
                  <input
                    type="checkbox"
                    aria-label={`Sélectionner ${t.title || filename(t.path)}`}
                    checked={selected.has(t.id)}
                    onChange={() => toggle(t.id)}
                  />
                </span>
                <div
                  role="cell"
                  className="track-name"
                  title={t.error ? `${t.path}\n${t.error}` : t.path}
                >
                  <span className={`file-icon ${t.error ? "has-error" : ""}`}>
                    <Music2 size={16} />
                  </span>
                  <span>
                    <strong>{t.title || filename(t.path)}</strong>
                    <small>
                      {t.error
                        ? "Fichier illisible"
                        : t.artist || "Artiste non renseigné"}
                    </small>
                  </span>
                </div>
                <span role="cell" className="muted truncate" title={t.album}>
                  {t.album || "—"}
                </span>
                <span role="cell">
                  <span className="format">{t.format}</span>
                </span>
                <span role="cell" className="mono muted">
                  {duration(t.duration)}
                </span>
                <span role="cell" className="muted quality">
                  {t.bitrate
                    ? `${t.bitrate} kb/s`
                    : t.sample_rate
                      ? `${(t.sample_rate / 1000).toFixed(1)} kHz`
                      : bytes(t.size)}
                </span>
              </div>
            );
          }}
        />
      ) : (
        <div className="empty">
          <span className="empty-icon">
            <Music2 size={30} />
          </span>
          <h2>
            {tracks.length
              ? "Aucun résultat"
              : "Votre prochain set commence ici"}
          </h2>
          <p>
            {tracks.length
              ? "Essayez une autre recherche ou un autre filtre."
              : "Ajoutez vos dossiers MP3, WAV, FLAC ou M4A. Les fichiers restent à leur emplacement."}
          </p>
          {!tracks.length && (
            <Button variant="default" onClick={onScan} disabled={scanning}>
              <FolderPlus size={16} /> Choisir mes dossiers
            </Button>
          )}
        </div>
      )}
      <div className="table-footer">
        <span>{filtered.length} fichier(s) affiché(s)</span>
        <span>
          {bytes(filtered.reduce((sum, t) => sum + t.size, 0))} · MP3, WAV,
          FLAC, M4A
        </span>
      </div>
    </>
  );
}
