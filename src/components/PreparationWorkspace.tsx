import type { ReactNode } from "react";
import {
  ArrowRight,
  FolderPlus,
  ListMusic,
  Upload,
  Download,
  FolderOutput,
  Plus,
} from "lucide-react";
import { Button } from "./ui/button";
export type PreparationStage = "playlist" | "complete" | "export";
export function PreparationWorkspace({
  stage,
  onStage,
  name,
  total,
  present,
  review,
  missing,
  onImport,
  onCreate,
  onSpotify,
  onScan,
  playlist,
  completion,
  exporter,
  imports,
}: {
  stage: PreparationStage;
  onStage: (stage: PreparationStage) => void;
  name: string;
  total: number;
  present: number;
  review: number;
  missing: number;
  onImport: () => void;
  onCreate: () => void;
  onSpotify?: () => void;
  onScan: () => void;
  playlist: ReactNode;
  completion: ReactNode;
  exporter: ReactNode;
  imports: ReactNode;
}) {
  const next = missing > 0 ? "complete" : "export";
  return (
    <div className="preparation-workspace">
      <div className="preparation-heading">
        <div>
          <p className="eyebrow">VOTRE PROCHAIN SET</p>
          <h1>Préparer un set</h1>
          <p>
            Choisissez vos titres. Retrouvez-les sur Soulseek. Exportez votre
            set.
          </p>
        </div>
        <div className="prep-import-actions">
          <Button variant="default" onClick={onCreate}>
            <Plus size={15} />
            Créer une playlist
          </Button>
          {onSpotify && (
            <Button onClick={onSpotify}>
              <ListMusic size={15} /> Mes likes Spotify
            </Button>
          )}
          <details className="prep-secondary">
            <summary>Autres sources</summary>
            <Button onClick={onImport}>
              <Upload size={15} /> Importer une playlist
            </Button>
            <Button onClick={onScan}>
              <FolderPlus size={15} /> Ajouter mes dossiers
            </Button>
          </details>
        </div>
      </div>
      <nav className="preparation-steps" aria-label="Étapes de préparation">
        {(
          [
            {
              id: "playlist",
              number: "01",
              label: "Playlist",
              detail: total
                ? `${total} titres souhaités`
                : "Choisir mes titres, sans fichiers",
              icon: ListMusic,
            },
            {
              id: "complete",
              number: "02",
              label: "Compléter",
              detail: missing
                ? `${missing} manquants`
                : "Rechercher et télécharger",
              icon: Download,
            },
            {
              id: "export",
              number: "03",
              label: "Exporter",
              detail: present
                ? `${present} titres prêts`
                : "Créer les copies et le M3U8",
              icon: FolderOutput,
            },
          ] as const
        ).map((s) => (
          <button
            type="button"
            className={`preparation-step ${stage === s.id ? "active" : ""}`}
            aria-current={stage === s.id ? "step" : undefined}
            key={s.id}
            onClick={() => onStage(s.id)}
          >
            <span className="preparation-step-number">{s.number}</span>
            <span>
              <strong>{s.label}</strong>
              <small>{s.detail}</small>
            </span>
            <s.icon size={18} />
          </button>
        ))}
      </nav>
      <div className="set-summary" aria-label="Résumé du set">
        <div>
          <strong>{name || "Votre première playlist"}</strong>
          <small>
            {total
              ? `${present} présents · ${review} à vérifier · ${missing} manquants`
              : "Ajoutez vos titres et artistes, ou choisissez vos morceaux likés Spotify."}
          </small>
        </div>
        {total > 0 && (
          <>
            <progress
              aria-label="Titres prêts à exporter"
              value={present}
              max={total}
            />
            <span className="mono">
              {Math.round((present / total) * 100)} %
            </span>
          </>
        )}
        {stage === "playlist" && total > 0 && (
          <Button size="small" onClick={() => onStage(next)}>
            {next === "complete"
              ? "Retrouver les manquants"
              : "Passer à l’export"}
            <ArrowRight size={14} />
          </Button>
        )}
        {stage !== "playlist" && (
          <Button
            variant="ghost"
            size="small"
            onClick={() => onStage("playlist")}
          >
            Revenir aux titres
          </Button>
        )}
      </div>
      <div className="preparation-stage" hidden={stage !== "playlist"}>
        {imports}
        {playlist}
      </div>
      <div className="preparation-stage" hidden={stage !== "complete"}>
        {completion}
      </div>
      <div className="preparation-stage" hidden={stage !== "export"}>
        {present > 0 && missing + review > 0 && (
          <p className="notice">
            {missing + review} titre(s) ne sont pas encore prêts. Cet export
            contient seulement les {present} fichier(s) présents et validés.
          </p>
        )}
        {present > 0 ? (
          exporter
        ) : (
          <div className="empty compact">
            <FolderOutput size={28} />
            <h2>Préparez vos fichiers avant l’export</h2>
            <p>
              Importez une playlist et vérifiez ses correspondances locales, ou
              complétez les titres manquants.
            </p>
            <Button onClick={() => onStage(total ? "complete" : "playlist")}>
              {total ? "Compléter ma playlist" : "Importer ma playlist"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
