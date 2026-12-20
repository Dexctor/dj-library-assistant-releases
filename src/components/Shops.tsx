import { useState } from "react";
import { ArrowRight, ExternalLink, FolderCheck } from "lucide-react";
import { command } from "../api";
import type { Entry } from "../types";
import { Button } from "./ui/button";

const shops = [
  { id: "beatport", label: "Beatport", detail: "Achat · électro, club" },
  { id: "bandcamp", label: "Bandcamp", detail: "Achat · indépendants" },
  { id: "qobuz", label: "Qobuz", detail: "Achat · haute qualité" },
  { id: "amazon", label: "Amazon Music", detail: "Achat · tous styles" },
  {
    id: "soundcloud",
    label: "SoundCloud",
    detail: "Parfois offert par l’artiste",
  },
  { id: "jamendo", label: "Jamendo", detail: "Gratuit · artistes libres" },
] as const;

/** Passe les titres manquants un par un et ouvre leur recherche dans une boutique. */
export function Shops({
  missing,
  watching,
  onAccount,
  onError,
}: {
  missing: Entry[];
  watching: boolean;
  onAccount: () => void;
  onError: (e: unknown) => void;
}) {
  const [current, setCurrent] = useState<number | null>(null);
  if (!missing.length)
    return (
      <div className="empty compact">
        <h2>Aucun titre manquant</h2>
        <p>
          Tous les titres de cette playlist ont un fichier, ou la playlist est
          vide.
        </p>
      </div>
    );
  const index = Math.max(
    0,
    missing.findIndex((e) => e.id === current),
  );
  const entry = missing[index];
  return (
    <section className="inline-panel" aria-label="Trouver en boutique">
      <div className="shop-current">
        <div className="truncate">
          <small>
            Titre {index + 1} sur {missing.length}
          </small>
          <h2 className="truncate">{entry.title}</h2>
          <span className="muted">{entry.artist}</span>
        </div>
        <Button
          disabled={missing.length < 2}
          onClick={() => setCurrent(missing[(index + 1) % missing.length].id)}
        >
          Suivant <ArrowRight size={15} />
        </Button>
      </div>
      <div className="shop-grid">
        {shops.map((s) => (
          <button
            type="button"
            className="shop"
            key={s.id}
            onClick={() => {
              // Garde ce titre affiché même si la liste change entre-temps.
              setCurrent(entry.id);
              void command("open_shop", {
                shop: s.id,
                artist: entry.artist,
                title: entry.title,
              }).catch(onError);
            }}
          >
            <strong>
              {s.label} <ExternalLink size={13} />
            </strong>
            <small>{s.detail}</small>
          </button>
        ))}
      </div>
      <p className="shop-watch">
        <FolderCheck size={16} />
        {watching ? (
          "Télécharge le fichier : il sera reconnu et coché tout seul."
        ) : (
          <>
            Les fichiers téléchargés peuvent être reconnus tout seuls.
            <Button size="small" onClick={onAccount}>
              Activer
            </Button>
          </>
        )}
      </p>
    </section>
  );
}
