/**
 * Lecteur YouTube du feed (phase 4) : chargement unique de l'API IFrame,
 * types minimaux et calculs purs (progression d'un segment, erreurs définitives).
 */

/** États de `YT.PlayerState`. */
export const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/**
 * Erreurs du lecteur IFrame : 2 = paramètre invalide, 5 = erreur HTML5,
 * 100 = vidéo supprimée ou privée, 101 / 150 = intégration refusée par l'auteur.
 * Seules 100, 101 et 150 retirent définitivement l'extrait du feed.
 */
export function isPermanentYoutubeError(code: number): boolean {
  return code === 100 || code === 101 || code === 150;
}

/** Avancement 0..1 dans le segment [start, end]. */
export function segmentFraction(tSec: number, startSec: number, endSec: number): number {
  if (endSec <= startSec) return 0;
  return Math.min(1, Math.max(0, (tSec - startSec) / (endSec - startSec)));
}

/** Pourcentage regardé (0..100, entier) du segment, à partir du plus loin atteint. */
export function segmentWatchedPct(maxSec: number, startSec: number, endSec: number): number {
  return Math.round(segmentFraction(maxSec, startSec, endSec) * 100);
}

/** « 1:05 » */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function youtubeWatchUrl(videoId: string, startSec: number): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.max(0, Math.floor(startSec))}s`;
}

// ---------------------------------------------------------------------------
// API IFrame (chargée une seule fois, à la demande)
// ---------------------------------------------------------------------------

export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setPlaybackRate(rate: number): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  destroy(): void;
}

export interface YTPlayerOptions {
  host?: string;
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (e: { target: YTPlayer }) => void;
    onStateChange?: (e: { data: number; target: YTPlayer }) => void;
    onError?: (e: { data: number; target: YTPlayer }) => void;
  };
}

export interface YTNamespace {
  Player: new (el: HTMLElement | string, opts: YTPlayerOptions) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("API YouTube indisponible côté serveur"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Chargement de l'API YouTube impossible (hors ligne ?)"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/**
 * WAV muet de 0,1 s : déverrouille le `<audio>` partagé (iOS) dans le geste
 * « Lancer la session » quand la première carte est un extrait YouTube.
 */
export function silentWavDataUri(): string {
  const rate = 8000;
  const samples = rate / 10;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const ascii = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  v.setUint32(4, 36 + samples, true);
  ascii(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  ascii(36, "data");
  v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128); // silence en PCM 8 bits non signé
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}
