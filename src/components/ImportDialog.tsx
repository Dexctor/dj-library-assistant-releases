import { useState } from "react";
import type { CsvMapping, CsvPreview } from "../types";
import { command } from "../api";
import { filename } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
export function ImportDialog({
  path,
  preview,
  onClose,
  onImported,
  onError,
  embedded = false,
}: {
  path: string;
  preview: CsvPreview | null;
  onClose: () => void;
  onImported: (id: number, message: string) => Promise<void>;
  onError: (e: unknown) => void;
  embedded?: boolean;
}) {
  const [name, setName] = useState(filename(path).replace(/\.[^.]+$/, ""));
  const auto = (patterns: string[], fallback: number) =>
    // Les exports Spotify placent « Artist URI(s) » avant « Artist Name(s) ».
    preview?.headers.findIndex(
      (h) =>
        !/\bur[il]\b/i.test(h) &&
        patterns.some((p) => h.toLowerCase().includes(p)),
    ) ?? fallback;
  const a = auto(["artist", "artiste"], 0);
  const t = auto(["track name", "title", "titre", "nom du titre"], 1);
  const d = auto(["duration", "durée"], -1);
  const i = auto(["isrc"], -1);
  const [map, setMap] = useState<CsvMapping>({
    artist: a < 0 ? 0 : a,
    title: t < 0 ? Math.min(1, (preview?.headers.length || 1) - 1) : t,
    duration: d < 0 ? null : d,
    isrc: i < 0 ? null : i,
    delimiter: preview?.delimiter || ",",
  });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await command("import_playlist", {
        path,
        name,
        mapping: preview ? map : null,
      });
      await onImported(
        r.playlist_id,
        `${r.count} titres importés · ${r.added} ajoutés · ${r.removed} retirés.`,
      );
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      inline={embedded}
      title="Importer une playlist"
      onClose={() => !busy && onClose()}
      wide
    >
      <p className="muted path-line">{path}</p>
      <label className="field">
        Nom de la playlist
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {preview && (
        <>
          <p className="muted">
            Les colonnes ont été détectées automatiquement : vérifiez-les puis
            importez. Durées acceptées en secondes, mm:ss ou millisecondes
            (exports Spotify).
          </p>
          <details className="advanced-options">
            <summary>Modifier les colonnes détectées</summary>{" "}
            <div className="form-grid">
              {(
                [
                  { key: "artist", label: "Artiste", optional: false },
                  { key: "title", label: "Titre", optional: false },
                  { key: "duration", label: "Durée", optional: true },
                  { key: "isrc", label: "ISRC", optional: true },
                ] as const
              ).map((f) => (
                <label className="field" key={f.key}>
                  {f.label}
                  <select
                    value={map[f.key] ?? ""}
                    onChange={(e) =>
                      setMap({
                        ...map,
                        [f.key]:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  >
                    {f.optional && <option value="">Non renseigné</option>}
                    {preview.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Colonne ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>{" "}
          <div className="preview-csv">
            <table>
              <thead>
                <tr>
                  {preview.headers.map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            Aperçu des 5 premières lignes · Séparateur{" "}
            {map.delimiter === ";"
              ? "point-virgule"
              : map.delimiter === ","
                ? "virgule"
                : "tabulation"}
            . Réimporter le même fichier conserve les décisions des titres
            inchangés.
          </p>
        </>
      )}
      <div className="dialog-actions">
        <Button onClick={onClose} disabled={busy}>
          Annuler
        </Button>
        <Button
          variant="default"
          onClick={submit}
          disabled={
            busy || !name.trim() || (!!preview && map.artist === map.title)
          }
        >
          {busy ? "Import en cours…" : "Importer et comparer"}
        </Button>
      </div>
    </Dialog>
  );
}
