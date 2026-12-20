import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  Account,
  Snapshot,
  ScanProgress,
  CsvPreview,
  CsvMapping,
  ImportResult,
  Entry,
  CopyPlan,
  CopyResult,
  ArchivePreview,
  Limits,
  FeedbackStatus,
  ReceivedNote,
  SpotifyPlaylist,
  SoulseekStatus,
  Wanted,
} from "./types";
type Commands = {
  cancel_music_suggestions: { args: undefined; result: void };
  music_suggestions: {
    args: { artist: string; title: string };
    result: (Wanted & { id: string; detail: string })[];
  };
  save_wishlist: {
    args: { id: number | null; name: string; wanted: Wanted[] };
    result: ImportResult;
  };
  spotify_liked: {
    args: { force: boolean; offset: number };
    result: { items: Wanted[]; total: number; next_offset: number | null };
  };
  soulseek_automatic: {
    args: { username: string; password: string };
    result: {
      server: { isConnected: boolean; isLoggedIn: boolean; username?: string };
      downloadRoot: string;
    };
  };
  soulseek_status: { args: undefined; result: SoulseekStatus };
  soulseek_connect: {
    args: { address: string; key: string; downloadRoot: string };
    result: { isConnected: boolean; isLoggedIn: boolean; username?: string };
  };
  soulseek_start: {
    args: { playlistId: number; entryIds: number[] };
    result: void;
  };
  soulseek_stop: { args: undefined; result: void };
  soulseek_disconnect: { args: undefined; result: void };
  soulseek_queue: {
    args: { tokens: string[]; confirmed: boolean };
    result: number;
  };
  soulseek_refresh: { args: undefined; result: SoulseekStatus };
  soulseek_cancel: { args: { token: string }; result: void };
  snapshot: { args: undefined; result: Snapshot };
  scan_progress: { args: undefined; result: ScanProgress };
  start_scan: { args: { roots: string[] }; result: void };
  cancel_scan: { args: undefined; result: void };
  csv_preview: { args: { path: string }; result: CsvPreview };
  import_playlist: {
    args: { path: string; name: string; mapping: CsvMapping | null };
    result: ImportResult;
  };
  playlist_entries: { args: { id: number }; result: Entry[] };
  save_decision: {
    args: { entryId: number; trackId: number | null };
    result: void;
  };
  save_decisions: {
    args: { decisions: [number, number | null][] };
    result: number;
  };
  account_status: { args: undefined; result: Account };
  account_save: {
    args: { name: string; watch: boolean; folder: string | null };
    result: void;
  };
  spotify_client: { args: { id: string }; result: void };
  spotify_link: { args: undefined; result: void };
  spotify_unlink: { args: undefined; result: void };
  open_spotify_dashboard: { args: undefined; result: void };
  open_shop: {
    args: { shop: string; artist: string; title: string };
    result: void;
  };
  check_incoming: { args: undefined; result: string[] };
  delete_playlist: { args: { id: number }; result: void };
  soulseek_shutdown: { args: undefined; result: void };
  spotify_playlists: { args: { force: boolean }; result: SpotifyPlaylist[] };
  spotify_cancel: { args: undefined; result: void };
  spotify_import: { args: { id: string; name: string }; result: ImportResult };
  feedback_status: { args: undefined; result: FeedbackStatus };
  send_feedback: { args: { kind: string; message: string }; result: boolean };
  flush_feedback: { args: undefined; result: number };
  feedback_received: { args: undefined; result: ReceivedNote[] };
  feedback_close: { args: { number: number }; result: void };
  reset_decision: { args: { entryId: number }; result: void };
  preview_copy: {
    args: {
      destination: string;
      label: string;
      mode: string;
      trackIds: number[];
      playlistId: number | null;
    };
    result: CopyPlan;
  };
  execute_copy: { args: { token: string }; result: CopyResult };
  preview_archive: {
    args: { path: string; limits: Limits };
    result: ArchivePreview;
  };
  extract_archive: {
    args: { token: string; destination: string };
    result: string;
  };
};
export const native = isTauri();
export function command<K extends keyof Commands>(
  name: K,
  args: Commands[K]["args"],
): Promise<Commands[K]["result"]> {
  if (!native)
    return Promise.reject(
      new Error(
        "Ouvrez l’application Windows pour accéder aux fichiers et à la base locale.",
      ),
    );
  return invoke(name, args);
}
export async function folders(multiple = false): Promise<string[]> {
  if (!native)
    throw new Error(
      "La sélection de dossiers est disponible dans l’application Windows.",
    );
  const paths = await open({
    directory: true,
    multiple,
    title: multiple
      ? "Ajouter des dossiers musicaux"
      : "Choisir le dossier de destination",
  });
  return paths === null ? [] : Array.isArray(paths) ? paths : [paths];
}
export async function file(extensions: string[]): Promise<string | null> {
  if (!native)
    throw new Error(
      "Ouvrez l’application Windows pour sélectionner un fichier.",
    );
  const path = await open({
    multiple: false,
    filters: [{ name: "Fichiers compatibles", extensions }],
  });
  return typeof path === "string" ? path : null;
}
