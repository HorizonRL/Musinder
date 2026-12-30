export type ServiceId = 'spotify' | 'apple' | 'demo';

export interface Track {
  /** Unique within a provider. A playlist holding a song twice still yields one Track. */
  id: string;
  title: string;
  artists: { id: string; name: string }[];
  album: { id: string; name: string };
  art?: string;
  durationMs: number;
  addedAt?: string;
  /** Every index this song holds in the playlist it was read from. */
  positions?: number[];
  /** Apple Music only: the id in the public catalog, used to find a preview. */
  catalogId?: string;
  /** Extra line on the card, such as which copy of a repeated song this is. */
  note?: string;
}

export interface Playlist {
  id: string;
  name: string;
  art?: string;
  count?: number;
  editable: boolean;
}

export type Scope =
  | { kind: 'playlist'; id: string; name: string }
  | { kind: 'library'; id: 'all' | 'repeats'; name: string }
  | { kind: 'artist'; id: string; name: string }
  | { kind: 'album'; id: string; name: string };

export type Progress = (done: number, total: number) => void;
/** Asked between requests. A removal that is told to stop reports the rest as failed. */
export type Stopped = () => boolean;

export interface RemoveResult {
  removed: Track[];
  failed: Track[];
  /** The service does not allow this app to delete at all. */
  unsupported?: boolean;
  /** The person stopped it, so nothing went wrong. */
  stopped?: boolean;
  message?: string;
}

export interface Provider {
  id: ServiceId;
  name: string;
  /** What the service calls the user's collection of songs. */
  libraryName: string;
  /** Separates saved progress between accounts. */
  account: string;
  /** Shown while choosing a list. */
  pickNote?: string;
  /** A side effect of removing songs from the whole library. */
  libraryNote?: string;
  playlists(): Promise<Playlist[]>;
  playlistTracks(id: string, onProgress?: Progress): Promise<Track[]>;
  library(onProgress?: Progress): Promise<Track[]>;
  remove(scope: Scope, tracks: Track[], onProgress?: Progress, stopped?: Stopped): Promise<RemoveResult>;
  /** Undo a removal. Missing for scopes where the service can't. */
  restore(scope: Scope): ((tracks: Track[]) => Promise<void>) | undefined;
  /** What is different after songs are put back into a playlist. */
  restoreNote?: string;
  /** What to do instead when deletion is unsupported. Resolves to the new playlist's name. */
  fallback?(scope: Scope, all: Track[], rejected: Track[]): Promise<string>;
  previewUrl?(track: Track): Promise<string | null>;
  signOut(): void | Promise<void>;
}
