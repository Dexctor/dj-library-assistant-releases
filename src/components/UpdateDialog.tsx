import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Download, Sparkles } from "lucide-react";
import { native } from "../api";
import { bytes } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

/**
 * Vérifie au lancement si une nouvelle version est publiée et la propose.
 * Sans connexion Internet, la vérification échoue en silence.
 */
export function UpdateDialog({
  blocked,
  request = 0,
  onResult,
  onChecking,
}: {
  blocked: boolean;
  request?: number;
  onResult?: (message: string) => void;
  onChecking?: (busy: boolean) => void;
}) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [installing, setInstalling] = useState(false);
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    onChecking?.(true);
    check()
      .then((u) => {
        if (!cancelled && u) setUpdate(u);
        if (!cancelled && request > 0)
          onResult?.(
            u
              ? `Mise à jour ${u.version} disponible.`
              : "Votre application est à jour.",
          );
      })
      .catch(() => {
        if (!cancelled && request > 0)
          onResult?.(
            "Impossible de vérifier les mises à jour. Vérifiez votre connexion Internet et réessayez.",
          );
        // Hors ligne ou serveur indisponible : on réessaiera au prochain lancement.
      })
      .finally(() => {
        if (!cancelled) onChecking?.(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (!update) return null;

  const install = async () => {
    setInstalling(true);
    setError("");
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") setTotal(event.data.contentLength ?? 0);
        else if (event.event === "Progress")
          setReceived((n) => n + event.data.chunkLength);
      });
      await relaunch();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setInstalling(false);
    }
  };

  return (
    <Dialog
      title="Mise à jour disponible"
      onClose={() => !installing && setUpdate(null)}
    >
      <div className="review-target">
        <strong>
          <Sparkles size={16} /> Version {update.version}
        </strong>
        <span>Vous utilisez la version {update.currentVersion}.</span>
      </div>
      {update.body && (
        <div className="update-notes">
          <p className="eyebrow">NOUVEAUTÉS</p>
          <p style={{ whiteSpace: "pre-line" }}>{update.body}</p>
        </div>
      )}
      {error && (
        <div className="alert" role="alert">
          Échec de la mise à jour : {error}
        </div>
      )}
      {installing && (
        <div role="status">
          <progress max={total || 1} value={total ? received : undefined} />
          <small className="muted">
            {total
              ? `Téléchargement ${bytes(received)} / ${bytes(total)}`
              : "Téléchargement…"}{" "}
            · l’application redémarrera automatiquement.
          </small>
        </div>
      )}
      {blocked && !installing && (
        <p className="muted">
          Un scan ou une copie est en cours. Attendez la fin pour installer.
        </p>
      )}
      <p className="footnote">
        Votre bibliothèque, vos playlists et vos décisions sont conservées.
      </p>
      <div className="dialog-actions">
        <Button disabled={installing} onClick={() => setUpdate(null)}>
          Plus tard
        </Button>
        <Button
          variant="default"
          disabled={installing || blocked}
          onClick={() => void install()}
        >
          <Download size={15} />
          {installing ? "Installation…" : "Mettre à jour maintenant"}
        </Button>
      </div>
    </Dialog>
  );
}
