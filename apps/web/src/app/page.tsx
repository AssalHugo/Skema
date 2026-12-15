import Link from "next/link";
import { Suspense } from "react";
import { getMonthlyBudgetStatus, getTtsMonthlyUsage } from "@/lib/ai/budget";
import { getSession } from "@/lib/auth";
import { listCourses } from "@/lib/courses";
import { SignOutButton } from "./sign-out-button";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-bold tracking-tight">Skema</h1>
      <p className="text-muted">Tes cours, en capsules verticales de 60 secondes.</p>
      <Suspense fallback={<p className="text-muted">Chargement…</p>}>
        <UserStatus />
      </Suspense>
    </main>
  );
}

const COURSE_STATUS: Record<string, string> = { processing: "analyse…", ready: "", failed: "échec" };

async function UserStatus() {
  const session = await getSession();
  if (!session) {
    return (
      <Link
        href="/login"
        className="rounded-lg bg-accent px-4 py-3 text-center font-semibold text-black"
      >
        Se connecter
      </Link>
    );
  }
  const [courses, budget, ttsQuotas] = await Promise.all([
    listCourses(session.user.id),
    getMonthlyBudgetStatus().catch(() => null),
    getTtsMonthlyUsage().catch(() => []),
  ]);
  const ttsWarnings = ttsQuotas.filter((q) => q.warning);
  return (
    <div className="flex flex-col gap-3">
      <p>
        Connecté en tant que <strong>{session.user.email}</strong>
      </p>
      {budget && (
        <p className={`text-xs ${budget.exceeded ? "text-red-400" : "text-muted"}`}>
          Budget du mois : {budget.spentEur.toFixed(2)} € / {budget.limitEur.toFixed(2)} €
          {budget.exceeded && " (plafond atteint — génération suspendue)"}
          {ttsWarnings.map((w) => (
            <span key={w.family} className="text-amber-400">
              {" "}
              · TTS {w.family} à {Math.round(w.ratio * 100)} % du palier gratuit
            </span>
          ))}
        </p>
      )}
      <Link href="/feed" className="rounded-lg bg-accent px-4 py-3 text-center font-semibold text-black">
        ▶ Réviser mes capsules
      </Link>
      <Link href="/upload" className="rounded-lg border border-white/20 px-4 py-3 text-center font-semibold">
        Importer un cours
      </Link>
      {courses.length > 0 && (
        <ul className="flex flex-col gap-2">
          {courses.map((c) => (
            <li key={c.id}>
              <Link href={`/courses/${c.id}`} className="flex justify-between rounded-lg border border-white/10 px-4 py-3">
                <span className="truncate">{c.title}</span>
                <span className="shrink-0 text-sm text-muted">
                  {COURSE_STATUS[c.status] || `${c.pageCount} p.`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <SignOutButton />
    </div>
  );
}
