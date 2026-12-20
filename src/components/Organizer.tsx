import { useState, useEffect } from "react";
import {
  FolderOutput,
  FolderOpen,
  Check,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import type { CopyPlan, Playlist, Track } from "../types";
import { command, folders } from "../api";
import { bytes } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
export function Organizer({
  tracks,
  selected,
  playlists,
  initialPlaylist,
  onError,
  onDone,
  embedded = false,
}: {
  tracks: Track[];
  selected: Set<number>;
  playlists: Playlist[];
  initialPlaylist: number | null;
  onError: (e: unknown) => void;
  onDone: (message: string) => Promise<void>;
  embedded?: boolean;
}) {
  const [source, setSource] = useState(
    initialPlaylist ? String(initialPlaylist) : "selection",
  );
  const [mode, setMode] = useState("playlist");
  const [label, setLabel] = useState("Mon set");
  const [destination, setDestination] = useState(() => {
    try {
      return localStorage.getItem("djla-export-destination") || "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    if (destination) {
      try {
        localStorage.setItem("djla-export-destination", destination);
      } catch {
        /* preference only */
      }
    }
  }, [destination]);
  const [plan, setPlan] = useState<CopyPlan | null>(null);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = async () => {
    setBusy(true);
    setResult("");
    try {
      setPlan(
        await command("preview_copy", {
          destination,
          label:
            source === "selection"
              ? label
              : playlists.find((p) => p.id === Number(source))?.name || label,
          mode,
          trackIds: [...selected],
          playlistId: source === "selection" ? null : Number(source),
        }),
      );
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  const execute = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await command("execute_copy", { token: plan.token });
      setPlan(null);
      setResult(r.folder);
      await onDone(
        `${r.copied} fichiers copiés et vérifiés · ${r.skipped_duplicates} doublons évités. Playlist M3U8 créée.`,
      );
    } catch (e) {
      setPlan(null);
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="section-heading">
        <div>
          <p className="eyebrow">PRÊT POUR LE PROCHAIN SET</p>
          <h1>Organisation</h1>
          <p>
            Une nouvelle bibliothèque, des copies vérifiées, vos originaux
            préservés.
          </p>
        </div>
        <span className="local-pill">
          <ShieldCheck size={14} /> Copie uniquement
        </span>
      </div>
      <div className="organize-layout" hidden={embedded && !!plan}>
        <section className="panel">
          <div className="panel-title">
            <FolderOutput size={18} />
            <h2>Préparer un export</h2>
          </div>
          {!embedded && (
            <>
              {" "}
              <label className="field">
                Morceaux à organiser
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  <option value="selection">
                    Sélection de la bibliothèque ({selected.size} fichier(s))
                  </option>
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · morceaux présents et validés
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}{" "}
          {source === "selection" && (
            <label className="field">
              Nom de l’export
              <input value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
          )}
          <details className="advanced-options">
            <summary>Options d’organisation</summary>{" "}
            <label className="field">
              Organisation des dossiers
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="playlist">Par playlist / sélection</option>
                <option value="artist">Par artiste</option>
                <option value="genre">Par genre</option>
              </select>
            </label>
          </details>{" "}
          <div className="field">
            <span>Dossier de destination</span>
            <Button
              onClick={async () => {
                try {
                  const [p] = await folders();
                  if (p) setDestination(p);
                } catch (e) {
                  onError(e);
                }
              }}
            >
              <FolderOpen size={16} />
              {destination ? "Changer de dossier" : "Choisir un dossier"}
            </Button>
            <small className="path-line">
              {destination ||
                "Un nouveau sous-dossier sera créé automatiquement."}
            </small>
          </div>
          <Button
            variant="default"
            onClick={preview}
            disabled={
              busy ||
              !destination ||
              (source === "selection" && !selected.size) ||
              !label.trim()
            }
          >
            Prévisualiser l’export <ArrowRight size={16} />
          </Button>
        </section>
        <aside
          className="panel export-notes"
          aria-label="Conseils pour l’export"
        >
          <span className="empty-icon">
            <ShieldCheck size={26} />
          </span>
          <h2>Vos originaux restent intacts</h2>
          <p>
            L’export crée un nouveau dossier et vérifie chaque copie avec une
            empreinte BLAKE3.
          </p>
          <ol>
            <li>Choisissez les fichiers ou une playlist.</li>
            <li>Vérifiez les noms et chemins proposés.</li>
            <li>Confirmez la copie et l’export M3U8.</li>
          </ol>
          <p className="footnote">
            Export générique pour import dans votre logiciel DJ. Les bases
            propriétaires Rekordbox, Serato, Engine DJ et VirtualDJ ne sont pas
            générées.
          </p>
          <span className="muted">
            {tracks.length} fichier(s) dans la bibliothèque
          </span>
        </aside>
      </div>
      {result && (
        <div className="success-panel">
          <Check size={19} />
          <div>
            <strong>Export terminé et vérifié</strong>
            <p className="path-line">{result}</p>
            <small>Ouvrez playlist.m3u8 dans votre logiciel DJ.</small>
          </div>
        </div>
      )}
      {plan && (
        <Dialog
          inline={embedded}
          wide
          title="Vérifier avant de copier"
          onClose={() => !busy && setPlan(null)}
        >
          <p>
            {plan.items.length} entrée(s) · {bytes(plan.bytes)} avant
            déduplication
          </p>
          <p className="muted path-line">{plan.destination}</p>
          <p>
            Chaque fichier sera copié dans un nouveau dossier. Les fichiers
            d’origine sont conservés.
          </p>
          {plan.warnings.length > 0 && (
            <div className="notice">
              {plan.warnings.length} collision(s) de noms résolue(s) avec un
              suffixe unique.
            </div>
          )}
          <div className="copy-preview">
            {plan.items.slice(0, 100).map((item, i) => (
              <div key={i}>
                <small className="truncate" title={item.source}>
                  {item.source}
                </small>
                <span>→ {item.relative}</span>
              </div>
            ))}
            {plan.items.length > 100 && (
              <p>Et {plan.items.length - 100} autre(s) entrée(s).</p>
            )}
          </div>
          <div className="dialog-actions">
            <Button disabled={busy} onClick={() => setPlan(null)}>
              Annuler
            </Button>
            <Button disabled={busy} variant="default" onClick={execute}>
              {busy
                ? "Copie et vérification en cours…"
                : "Confirmer la copie et créer le M3U8"}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
