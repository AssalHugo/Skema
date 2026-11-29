CREATE TABLE "youtube_channels" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"entry_key" text NOT NULL,
	"handle" text,
	"title" text NOT NULL,
	"language" text NOT NULL,
	"uploads_playlist_id" text NOT NULL,
	"disciplines" text[] DEFAULT '{}'::text[] NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"refreshed_at" timestamp with time zone,
	"video_count" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "youtube_videos_cache" ADD COLUMN "channel_title" text;--> statement-breakpoint
ALTER TABLE "youtube_videos_cache" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "youtube_videos_cache" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "youtube_videos_cache" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "youtube_videos_cache" ADD COLUMN "source" text DEFAULT 'channel' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "episodes_youtube_concept_uq" ON "episodes" USING btree ("concept_id") WHERE engine_type in ('youtube_short', 'youtube_clip');--> statement-breakpoint
CREATE INDEX "youtube_videos_cache_channel_id_idx" ON "youtube_videos_cache" USING btree ("channel_id");