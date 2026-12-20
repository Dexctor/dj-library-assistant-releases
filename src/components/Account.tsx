import { useState, type ReactNode } from "react";
import { Download, ExternalLink, FolderOpen, Music2 } from "lucide-react";
import { command, folders } from "../api";
import type { Account } from "../types";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

/** Premier lancement : un nom, et c'est tout. */
export function Welcome({
  onDone,
  onLater,
}: {
  onDone: () => Promise<void>;
  onLater: () => void;
}) {
  const [name, setName] = useState("");
  const [watch, setWatch] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await command("account_save", { name, watch, folder: null });
      await onDone();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Bienvenue dans DJ Assistant" onClose={onLater}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !busy) void start();
        }}
      >
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <label className="field">
          Ton nom ou ton nom de DJ
          <input
            autoFocus
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="check-line">
          <input
            type="checkbox"
            checked={watch}
            onChange={(e) => setWatch(e.target.checked)}
          />
          <span>
            Reconnaître les morceaux que je télécharge
            <small>
              L’app regarde ton dossier Téléchargements et coche les titres de
              tes playlists dès qu’ils arrivent.
            </small>
          </span>
        </label>
        <p className="muted">
          Ton profil reste sur ce PC : pas de mot de passe, pas d’inscription.
        </p>
        <div className="dialog-actions">
          <Button disabled={busy} onClick={onLater}>
            Plus tard
          </Button>
          <Button
            type="submit"
            variant="default"
            disabled={busy || !name.trim()}
          >
            Créer mon profil
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Service({
  icon,
  name,
  state,
  linked,
  children,
}: {
  icon: ReactNode;
  name: string;
  state: string;
  linked: boolean;
  children: ReactNode;
}) {
  return (
    <section className="panel account-service" aria-label={name}>
      <div className="account-service-head">
        {icon}
        <h2>{name}</h2>
        <span className={`badge ${linked ? "reliable" : "neutral"}`}>
          {state}
        </span>
      </div>
      {children}
    </section>
  );
}

export function AccountPage({
  account,
  onChanged,
  onError,
  onSoulseek,
  onSpotify,
}: {
  account: Account | null;
  onChanged: () => Promise<void>;
  onError: (e: unknown) => void;
  onSoulseek: () => void;
  onSpotify: () => void;
}) {
  const profile = account?.profile;
  const [name, setName] = useState(profile?.name ?? "");
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState("");
  const run = async (step: string, action: () => Promise<unknown>) => {
    setBusy(step);
    try {
      await action();
    } catch (e) {
      onError(e);
    } finally {
      // Même après un échec, l'état affiché doit être l'état réel.
      await onChanged().catch(onError);
      setBusy("");
    }
  };
  const save = (watch: boolean, folder: string | null = null) =>
    command("account_save", {
      name: name.trim() || profile?.name || "",
      watch,
      folder,
    });
  const ready = !!profile?.name;
  return (
    <div className="account-page">
      <div className="section-heading">
        <div>
          <h1>{profile?.name || "Mon compte"}</h1>
          <p>Ton profil et tes comptes liés. Tout reste sur ce PC.</p>
        </div>
      </div>

      <form
        className="panel account-name"
        onSubmit={(e) => {
          e.preventDefault();
          void run("name", () => save(profile?.watch ?? false));
        }}
      >
        <label className="field">
          Ton nom ou ton nom de DJ
          <input
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <Button
          type="submit"
          disabled={!!busy || !name.trim() || name.trim() === profile?.name}
        >
          Enregistrer
        </Button>
        <small>Il accompagne aussi les remarques que tu envoies.</small>
      </form>

      <Service
        icon={<Music2 size={18} />}
        name="Spotify"
        linked={!!account?.spotify_linked}
        state={
          account?.spotify_linked
            ? `Lié${profile?.spotify_name ? ` : ${profile.spotify_name}` : ""}`
            : "Non lié"
        }
      >
        <p>
          Retrouve tes likes et tes playlists. L’app peut seulement les lire.
        </p>
        {account?.spotify_linked ? (
          <div className="actions">
            <Button variant="default" onClick={onSpotify}>
              Choisir des morceaux
            </Button>
            <Button
              disabled={!!busy}
              onClick={() =>
                void run("unlink", () => command("spotify_unlink", undefined))
              }
            >
              Délier
            </Button>
          </div>
        ) : account?.spotify_ready ? (
          <div className="actions">
            <Button
              variant="default"
              disabled={!!busy}
              onClick={() =>
                void run("link", () => command("spotify_link", undefined))
              }
            >
              <ExternalLink size={15} />
              {busy === "link"
                ? "Accepte dans ton navigateur…"
                : "Lier mon compte Spotify"}
            </Button>
            {busy === "link" && (
              <Button
                onClick={() =>
                  void command("spotify_cancel", undefined).catch(onError)
                }
              >
                Annuler
              </Button>
            )}
          </div>
        ) : null}
        {!account?.spotify_linked && (
          <details open={!account?.spotify_ready}>
            <summary>
              {account?.spotify_ready
                ? "Changer de Client ID"
                : "À faire une seule fois (2 minutes, compte Premium)"}
            </summary>
            <ol className="account-steps">
              <li>
                Ouvre l’espace développeur de Spotify et connecte-toi.{" "}
                <Button
                  size="small"
                  onClick={() =>
                    void command("open_spotify_dashboard", undefined).catch(
                      onError,
                    )
                  }
                >
                  <ExternalLink size={13} /> Ouvrir
                </Button>
              </li>
              <li>
                Clique sur <strong>Create app</strong>, mets le nom que tu veux
                et coche <strong>Web API</strong>.
              </li>
              <li>
                Dans <strong>Redirect URI</strong>, colle{" "}
                <code>http://127.0.0.1:8765/callback</code>
              </li>
              <li>
                Enregistre, puis copie le <strong>Client ID</strong> ici :
              </li>
            </ol>
            <form
              className="account-inline"
              onSubmit={(e) => {
                e.preventDefault();
                void run("client", async () => {
                  await command("spotify_client", { id: clientId });
                  setClientId("");
                });
              }}
            >
              <input
                aria-label="Client ID Spotify"
                placeholder="Client ID (32 caractères)"
                value={clientId}
                spellCheck={false}
                onChange={(e) => setClientId(e.target.value)}
              />
              <Button type="submit" disabled={!!busy || !clientId.trim()}>
                Enregistrer
              </Button>
            </form>
          </details>
        )}
      </Service>

      <Service
        icon={<Download size={18} />}
        name="Soulseek"
        linked={!!account?.soulseek_running}
        state={account?.soulseek_running ? "Connecteur actif" : "Arrêté"}
      >
        <p>
          Facultatif. Ton mot de passe n’est pas enregistré, et le connecteur
          s’arrête quand tu fermes l’app.
        </p>
        <div className="actions">
          <Button onClick={onSoulseek}>
            {account?.soulseek_running ? "Ouvrir" : "Se connecter"}
          </Button>
          {account?.soulseek_running && (
            <Button
              disabled={!!busy}
              onClick={() =>
                void run("stop", () => command("soulseek_shutdown", undefined))
              }
            >
              {busy === "stop" ? "Arrêt…" : "Arrêter"}
            </Button>
          )}
        </div>
      </Service>

      <Service
        icon={<FolderOpen size={18} />}
        name="Dossier de téléchargement"
        linked={!!profile?.watch}
        state={profile?.watch ? "Surveillé" : "Désactivé"}
      >
        <p>
          Quand tu télécharges un morceau d’une de tes playlists, l’app le
          reconnaît et le coche. Les autres fichiers sont ignorés.
        </p>
        {profile?.watch && <code className="path-line">{profile.folder}</code>}
        <div className="actions">
          <Button
            disabled={!!busy || !ready}
            onClick={() => void run("watch", () => save(!profile?.watch))}
          >
            {profile?.watch ? "Désactiver" : "Activer"}
          </Button>
          <Button
            disabled={!!busy || !ready}
            onClick={() =>
              void run("folder", async () => {
                const [folder] = await folders();
                if (folder) await save(true, folder);
              })
            }
          >
            Choisir un autre dossier
          </Button>
        </div>
        {!ready && <small>Enregistre d’abord ton nom ci-dessus.</small>}
      </Service>
    </div>
  );
}
