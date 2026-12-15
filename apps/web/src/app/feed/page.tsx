import { redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { VerticalFeed } from "@/components/player/VerticalFeed";
import { getSession } from "@/lib/auth";
import { getFeedForUser } from "@/lib/feed/queries";

export const metadata = { title: "Session · Skema" };

const Uuid = z.uuid();

/** Feed vertical de révision : `/feed`, `/feed?course=<id>`, `/feed?chapter=<id>`. */
export default function FeedPage({ searchParams }: PageProps<"/feed">) {
  return (
    <Suspense fallback={<div aria-hidden className="player h-dvh bg-player-bg" />}>
      <FeedSection searchParams={searchParams} />
    </Suspense>
  );
}

async function FeedSection({ searchParams }: { searchParams: PageProps<"/feed">["searchParams"] }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const raw = await searchParams;
  const courseParam = typeof raw.course === "string" && raw.course.length > 0 ? raw.course : null;
  const chapterParam = typeof raw.chapter === "string" && raw.chapter.length > 0 ? raw.chapter : null;
  const course = courseParam ? Uuid.safeParse(courseParam) : null;
  const chapter = chapterParam ? Uuid.safeParse(chapterParam) : null;
  const invalidFilter = (course !== null && !course.success) || (chapter !== null && !chapter.success);
  const filter = {
    courseId: course?.success ? course.data : undefined,
    chapterId: chapter?.success ? chapter.data : undefined,
  };
  const items = invalidFilter ? [] : await getFeedForUser(session.user.id, filter);
  const title = filter.chapterId
    ? (items[0]?.chapterTitle ?? "Chapitre")
    : filter.courseId
      ? (items[0]?.courseTitle ?? "Cours")
      : "Toutes mes capsules";
  const exitHref = filter.courseId ? `/courses/${filter.courseId}` : "/";
  return <VerticalFeed items={items} title={title} exitHref={exitHref} />;
}
