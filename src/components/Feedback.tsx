import { useCallback, useEffect, useState } from "react";
import {
  Send,
  Bug,
  Lightbulb,
  MessageSquare,
  Inbox,
  RefreshCw,
  Check,
  Clock,
} from "lucide-react";
import { command, native } from "../api";
import type { FeedbackStatus, ReceivedNote } from "../types";
import { Button } from "./ui/button";

const kinds = [
  { id: "bug", label: "Problème", icon: Bug },
  { id: "idee", label: "Idée", icon: Lightbulb },
  { id: "autre", label: "Autre", icon: MessageSquare },
] as const;

const kindLabel = (k: string) =>
  kinds.find((x) => x.id === k)?.label ?? "Remarque";

const localDate = (secondsOrIso: string) => {
  const d = /^\d+$/.test(secondsOrIso)
    ? new Date(Number(secondsOrIso) * 1000)
    : new Date(secondsOrIso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
};

export function Feedback({ onError }: { onError: (e: unknown) => void }) {
  const [status, setStatus] = useState<FeedbackStatus | null>(null);
  const [kind, setKind] = useState<string>("bug");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState("");
  const [received, setReceived] = useState<ReceivedNote[] | null>(null);
  const [loadingReceived, setLoadingReceived] = useState(false);

  const refresh = useCallback(async () => {
    if (!native) return;
    setStatus(await command("feedback_status", undefined));
  }, []);

  const loadReceived = useCallback(async () => {
    setLoadingReceived(true);
    try {
      setReceived(await command("feedback_received", undefined));
    } catch (e) {
      onError(e);
    } finally {
      setLoadingReceived(false);
    }
  }, [onError]);

  useEffect(() => {
    void refresh().catch(onError);
  }, [refresh, onError]);

  useEffect(() => {
    if (status?.owner && status.configured && received === null)
      void loadReceived();
  }, [status, received, loadReceived]);

  const send = async () => {
    if (!message.trim() || sending) return;
    setSending(true);
    setResult("");
    try {
      const sent = await command("send_feedback", { kind, message });
      setMessage("");
      setResult(
        sent
          ? "Merci ! Ta remarque a bien été envoyée."
          : "Remarque enregistrée. Elle partira automatiquement dès que tu seras connecté à Internet.",
      );
      await refresh();
    } catch (e) {
      onError(e);
    } finally {
      setSending(false);
    }
  };

  const pending = status?.notes.filter((n) => !n.sent).length ?? 0;

  return (
    <>
      <div className="section-heading">
        <div>
          <p className="eyebrow">TON AVIS COMPTE</p>
          <h1>Remarques</h1>
          <p>
            Un bug, une idée, un truc pas clair ? Écris-le ici, je le reçois
            directement.
          </p>
        </div>
      </div>

      <div className="feedback-layout">
        <section className="panel">
          <h2>Nouvelle remarque</h2>

          <div
            className="segmented"
            role="radiogroup"
            aria-label="Type de remarque"
          >
            {kinds.map((k) => (
              <button
                key={k.id}
                role="radio"
                aria-checked={kind === k.id}
                className={kind === k.id ? "active" : ""}
                onClick={() => setKind(k.id)}
              >
                <k.icon size={15} /> {k.label}
              </button>
            ))}
          </div>

          <label className="field">
            Ta remarque
            <textarea
              className="feedback-text"
              rows={7}
              maxLength={5000}
              value={message}
              placeholder={
                kind === "bug"
                  ? "Qu’est-ce qui s’est passé ? Sur quel écran ? Qu’attendais-tu ?"
                  : kind === "idee"
                    ? "Qu’est-ce qui te ferait gagner du temps ?"
                    : "Dis-moi tout…"
              }
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
          </label>

          {result && (
            <div className="notice" role="status">
              <Check size={16} /> <span>{result}</span>
            </div>
          )}

          <div className="feedback-actions">
            <small className="muted">Ctrl + Entrée pour envoyer</small>
            <Button
              variant="default"
              disabled={!message.trim() || sending || !native}
              onClick={() => void send()}
            >
              <Send size={15} /> {sending ? "Envoi…" : "Envoyer"}
            </Button>
          </div>
          {status && !status.configured && (
            <p className="footnote">
              L’envoi n’est pas encore activé dans cette version : tes remarques
              sont gardées sur ce PC.
            </p>
          )}
        </section>

        <section className="panel">
          <div className="panel-title">
            <h2>Mes remarques</h2>
            {pending > 0 && (
              <span className="badge review">{pending} en attente</span>
            )}
          </div>
          {status?.notes.length ? (
            <div className="feedback-list" tabIndex={0}>
              {status.notes.map((n) => (
                <div key={n.id} className="feedback-item">
                  <div className="feedback-meta">
                    <span className="badge neutral">{kindLabel(n.kind)}</span>
                    <small className="muted">{localDate(n.created_at)}</small>
                    {n.sent ? (
                      <span className="badge reliable">
                        <Check size={11} /> Envoyée
                      </span>
                    ) : (
                      <span className="badge review">
                        <Clock size={11} /> En attente
                      </span>
                    )}
                  </div>
                  <p>{n.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">Aucune remarque pour l’instant.</p>
          )}
        </section>
      </div>

      {status?.owner && (
        <section className="panel received-panel">
          <div className="panel-title">
            <Inbox size={18} />
            <h2>Remarques reçues</h2>
            {received && (
              <span className="badge neutral">{received.length}</span>
            )}
            <Button
              size="small"
              disabled={loadingReceived || !status.configured}
              onClick={() => void loadReceived()}
            >
              <RefreshCw size={14} className={loadingReceived ? "spin" : ""} />{" "}
              Actualiser
            </Button>
          </div>
          {!status.configured ? (
            <p className="muted">
              Jeton GitHub absent de cette version : reconstruis avec le script
              de publication.
            </p>
          ) : received?.length ? (
            <div className="feedback-list">
              {received.map((r) => (
                <div key={r.number} className="feedback-item">
                  <div className="feedback-meta">
                    <strong>{r.title}</strong>
                    <small className="muted">{localDate(r.created_at)}</small>
                  </div>
                  <p>{r.body}</p>
                  <Button
                    size="small"
                    onClick={async () => {
                      try {
                        await command("feedback_close", { number: r.number });
                        setReceived(
                          (list) =>
                            list?.filter((x) => x.number !== r.number) ?? null,
                        );
                      } catch (e) {
                        onError(e);
                      }
                    }}
                  >
                    <Check size={14} /> Marquer comme traitée
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">
              {loadingReceived ? "Chargement…" : "Aucune nouvelle remarque."}
            </p>
          )}
        </section>
      )}
    </>
  );
}
