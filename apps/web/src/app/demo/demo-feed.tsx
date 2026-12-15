"use client";
import { VerticalFeed } from "@/components/player/VerticalFeed";
import type { FeedItem } from "@/lib/feed/types";

const noop = () => {};

export function DemoFeed({ items }: { items: FeedItem[] }) {
  return <VerticalFeed items={items} title="Démo · La chaîne respiratoire" exitHref="/" reportProgress={noop} reportUnavailable={noop} />;
}
