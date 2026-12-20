import { useState } from "react";
import { FolderOpen, PackageOpen } from "lucide-react";
import { command, folders } from "../api";
import type { ArchivePreview } from "../types";
import { bytes } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
export function ArchiveDialog({
  plan,
  onClose,
  onError,
  onDone,
}: {
  plan: ArchivePreview;
  onClose: () => void;
  onError: (e: unknown) => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [dest, setDest] = useState("");
  const [busy, setBusy] = useState(false);
  const extract = async () => {
    setBusy(true);
    try {
      const path = await command("extract_archive", {
        token: plan.token,
        destination: dest,
      });
      await onDone(`Archive extraite dans ${path}. Le scan a démarré.`);
      onClose();
    } catch (e) {
      onError(e);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Importer une archive ZIP"
      wide
      onClose={() => !busy && onClose()}
    >
      <p className="muted path-line">{plan.source}</p>
      <div className="notice">
        <PackageOpen size={18} />
        {plan.audio_count} fichier(s) audio · {bytes(plan.bytes)} décompressés
        au total
      </div>
      <p>
        Seuls les fichiers audio seront extraits dans un nouveau dossier. Les
        liens, chemins dangereux et archives dépassant les limites sont refusés.
      </p>
      <div className="copy-preview">
        {plan.items
          .filter((i) => i.audio)
          .slice(0, 100)
          .map((item, i) => (
            <div key={i}>
              <span>{item.name}</span>
              <small>{bytes(item.size)}</small>
            </div>
          ))}
        {plan.audio_count > 100 && (
          <p>Et {plan.audio_count - 100} autre(s) fichier(s).</p>
        )}
      </div>
      <div className="field">
        <span>Destination de l’extraction</span>
        <Button
          onClick={async () => {
            try {
              const [p] = await folders();
              if (p) setDest(p);
            } catch (e) {
              onError(e);
            }
          }}
        >
          <FolderOpen size={16} />
          {dest ? "Changer de dossier" : "Choisir un dossier"}
        </Button>
        <small className="path-line">{dest}</small>
      </div>
      <div className="dialog-actions">
        <Button disabled={busy} onClick={onClose}>
          Annuler
        </Button>
        <Button
          variant="default"
          disabled={busy || !dest || !plan.audio_count}
          onClick={extract}
        >
          {busy ? "Extraction en cours…" : "Extraire et scanner"}
        </Button>
      </div>
    </Dialog>
  );
}
