/** Données du feed vertical, partagées entre le serveur et le lecteur client. */
import type { GeneratedStoryboard, QuizQuestion } from "@/lib/storyboard/types";

interface FeedItemBase {
  episodeId: string;
  /** Concept de la capsule : place un extrait YouTube après la capsule générée du même concept. */
  conceptId: string;
  title: string;
  courseTitle: string;
  chapterTitle: string;
  progress: { watchedPct: number; quizCorrect: boolean | null } | null;
}

/** Capsule du moteur 2 (Live Web Rendering). */
export interface GeneratedFeedItem extends FeedItemBase {
  kind: "generated";
  storyboard: GeneratedStoryboard;
}

/** Extrait YouTube du moteur 1 (iframe, segment `startSec` → `endSec`). */
export interface YoutubeClip {
  videoId: string;
  startSec: number;
  endSec: number;
  isShort: boolean;
  channelTitle: string | null;
  /** fr | en : sous-titres activés pour les vidéos en anglais. */
  language: string;
  quiz: QuizQuestion | null;
}

export interface YoutubeFeedItem extends FeedItemBase {
  kind: "youtube";
  clip: YoutubeClip;
}

export type FeedItem = GeneratedFeedItem | YoutubeFeedItem;

export function feedItemDurationMs(item: FeedItem): number {
  return item.kind === "generated" ? item.storyboard.totalDurationMs : (item.clip.endSec - item.clip.startSec) * 1000;
}

export interface ProgressUpdate {
  episodeId: string;
  /** 0..100 : on ne conserve que le maximum atteint. */
  watchedPct?: number;
  quizCorrect?: boolean;
}
