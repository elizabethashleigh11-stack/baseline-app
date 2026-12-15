import Link from "next/link";
import { redirect } from "next/navigation";
import TrendsExportControls from "@/app/components/TrendsExportControls";
import { getPortalSession } from "@/lib/portal/session";

export default async function CommunicationTrendsPage() {
  const { supabase, user, role } = await getPortalSession();
  if (!user || !role) redirect("/login");
  if (role !== "parent") redirect("/professional-portal");

  const { data, error } = await supabase
    .from("user_reflections")
    .select("guardrail_categories, tone_score")
    .eq("user_id", user.id);
  if (error) throw error;

  const guardrailBreakdown: Record<string, number> = {};
  for (const reflection of data ?? []) {
    const categories = Array.isArray(reflection.guardrail_categories)
      ? reflection.guardrail_categories
      : [];
    for (const category of categories) {
      if (typeof category === "string") {
        guardrailBreakdown[category] = (guardrailBreakdown[category] ?? 0) + 1;
      }
    }
  }
  const scores = (data ?? [])
    .map((reflection) =>
      reflection.tone_score === null ? null : Number(reflection.tone_score)
    )
    .filter((score): score is number => score !== null && Number.isFinite(score));
  const averageToneScore =
    scores.length > 0
      ? Math.round(
          (scores.reduce((total, score) => total + score, 0) / scores.length) *
            100
        ) / 100
      : null;

  return (
    <main className="min-h-screen bg-slate-gray/5 px-4 py-6 sm:px-6 print:bg-crisp-white print:px-0">
      <article className="mx-auto max-w-2xl rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-8 print:border-0 print:p-0 print:shadow-none">
        <Link
          href="/parent-portal"
          className="text-sm font-semibold text-navy-blue underline-offset-4 hover:underline print:hidden"
        >
          ← Back to Parent Portal
        </Link>
        <p className="mt-5 text-sm font-semibold uppercase tracking-wide text-slate-gray">
          Voluntary private export
        </p>
        <h1 className="mt-1 text-2xl font-bold text-navy-blue sm:text-3xl">
          My Communication Trends
        </h1>
        <p className="mt-3 rounded-xl border border-slate-gray/20 bg-slate-gray/10 p-4 text-sm leading-relaxed text-navy-blue">
          This summary contains only your own communication reflection metrics.
          It is voluntary and is never shared with the court or Professional
          Portal by default.
        </p>

        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-gray/20 p-4">
            <dt className="text-sm text-slate-gray">Flagged drafts analyzed</dt>
            <dd className="mt-1 text-2xl font-semibold text-navy-blue">
              {data?.length ?? 0}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-gray/20 p-4">
            <dt className="text-sm text-slate-gray">Average tone score</dt>
            <dd className="mt-1 text-2xl font-semibold text-navy-blue">
              {averageToneScore ?? "—"}
            </dd>
          </div>
        </dl>

        <section className="mt-6">
          <h2 className="text-lg font-semibold text-navy-blue">
            Guardrail breakdown
          </h2>
          {Object.keys(guardrailBreakdown).length === 0 ? (
            <p className="mt-2 text-sm text-slate-gray">
              No guardrail flags have been recorded.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-gray/20">
              {Object.entries(guardrailBreakdown).map(([category, count]) => (
                <li
                  key={category}
                  className="flex items-center justify-between gap-4 py-3 text-sm"
                >
                  <span className="text-navy-blue">{category}</span>
                  <span className="font-semibold text-slate-gray">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <TrendsExportControls
          analysisCount={data?.length ?? 0}
          averageToneScore={averageToneScore}
          guardrailBreakdown={guardrailBreakdown}
        />
      </article>
    </main>
  );
}
