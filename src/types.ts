export interface Track {
  id: number;
  path: string;
  size: number;
  modified: string;
  artist: string;
  title: string;
  album: string;
  genre: string;
  duration: number;
  bitrate: number;
  sample_rate: number;
  format: string;
  isrc: string;
  error: string | null;
  hash: string | null;
}
export interface Wanted {
  artist: string;
  title: string;
  duration: number | null;
  isrc: string;
  path: string | null;
}
export interface Candidate {
  track_id: number;
  score: number;
  status: string;
  reasons: string[];
}
export interface Entry extends Wanted {
  id: number;
  position: number;
  track_id: number | null;
  manual: boolean;
  status: string;
  reasons: string[];
  candidates: Candidate[];
}
export interface Playlist {
  id: number;
  name: string;
  source: string;
  count: number;
}
export interface ScanProgress {
  running: boolean;
  phase: string;
  total: number;
  processed: number;
  cached: number;
  errors: number;
  current: string;
  cancelled: boolean;
}
export interface Log {
  id: number;
  kind: string;
  message: string;
  created_at: string;
}
export interface Snapshot {
  tracks: Track[];
  playlists: Playlist[];
  logs: Log[];
  progress: ScanProgress;
  data_dir: string;
}
export interface CsvPreview {
  headers: string[];
  rows: string[][];
  delimiter: string;
}
export interface CsvMapping {
  artist: number;
  title: number;
  duration: number | null;
  isrc: number | null;
  delimiter: string;
}
export interface ImportResult {
  playlist_id: number;
  count: number;
  added: number;
  removed: number;
}
export interface CopyItem {
  track_id: number;
  source: string;
  relative: string;
  size: number;
  modified: string;
}
export interface CopyPlan {
  token: string;
  destination: string;
  label: string;
  items: CopyItem[];
  bytes: number;
  warnings: string[];
}
export interface CopyResult {
  folder: string;
  copied: number;
  skipped_duplicates: number;
  playlist: string;
}
export interface Limits {
  max_files: number;
  max_total: number;
  max_file: number;
  max_ratio: number;
}
export interface ArchivePreview {
  token: string;
  source: string;
  items: { name: string; size: number; audio: boolean }[];
  bytes: number;
  audio_count: number;
}
export type Page =
  "library" | "playlists" | "organize" | "account" | "feedback" | "settings";
export type Account = {
  profile: {
    name: string;
    watch: boolean;
    folder: string;
    spotify_name: string;
  };
  spotify_ready: boolean;
  spotify_linked: boolean;
  soulseek_running: boolean;
};
export type SpotifyPlaylist = {
  id: string;
  name: string;
  count: number;
  readable: boolean;
};
export type FeedbackNote = {
  id: number;
  kind: string;
  message: string;
  created_at: string;
  sent: boolean;
  issue: number | null;
};
export type FeedbackStatus = {
  configured: boolean;
  owner: boolean;
  notes: FeedbackNote[];
};
export type ReceivedNote = {
  number: number;
  title: string;
  body: string;
  created_at: string;
  url: string;
};
export interface SoulseekFile {
  token: string;
  entry_id: number;
  artist: string;
  title: string;
  username: string;
  filename: string;
  size: number;
  duration: number | null;
  bitrate: number | null;
  free_slot: boolean;
  queue: number;
}
export interface SoulseekDownload {
  token: string;
  entry_id: number;
  title: string;
  username: string;
  filename: string;
  size: number;
  bytes: number;
  state: string;
  error: string | null;
  imported: boolean;
  folder: string;
  transfer_id: string | null;
}
export interface SoulseekStatus {
  configured: boolean;
  queueing: boolean;
  progress: {
    running: boolean;
    total: number;
    processed: number;
    current: string;
    error: string | null;
  };
  results: SoulseekFile[];
  downloads: SoulseekDownload[];
}
