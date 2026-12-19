import { redirect } from "next/navigation";
import { getPortalSession } from "@/lib/portal/session";
import MoodHeatmap from "@/app/app/MoodHeatmap";
import ReflectionInput from "@/app/app/ReflectionInput";
import SignOutButton from "@/app/components/SignOutButton";
import Link from "next/link";

const quickActions = [
  { label: "New Message", emoji: "💬", href: "/parent-portal/messages" },
  { label: "Log Expense", emoji: "🧾", href: "/parent-portal/expenses" },
];

export default async function ParentPortalPage() {
  const { supabase, user, role } = await getPortalSession();

  if (!user || !role) {
    redirect("/login");
  }

  if (role === "professional") {
    redirect("/professional-portal");
  }

  const today = new Date();
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - 29);
  const { data: reflectionsData } = await supabase
    .from("reflections")
    .select("entry_date, tags, text")
    .eq("user_id", user.id)
    .gte("entry_date", startDate.toISOString().slice(0, 10))
    .lte("entry_date", today.toISOString().slice(0, 10))
    .order("entry_date", { ascending: true });

  const reflections = (reflectionsData ?? []).map((reflection) => ({
    entry_date: reflection.entry_date,
    text: typeof reflection.text === "string" ? reflection.text : "",
    tags: Array.isArray(reflection.tags)
      ? reflection.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
  }));

  const { data: privateMetrics, error: metricsError } = await supabase
    .from("user_reflections")
    .select("guardrail_categories, tone_score")
    .eq("user_id", user.id);
  if (metricsError) throw metricsError;

  const guardrailBreakdown: Record<string, number> = {};
  for (const reflection of privateMetrics ?? []) {
    const categories = Array.isArray(reflection.guardrail_categories)
      ? reflection.guardrail_categories
      : [];
    for (const category of categories) {
      if (typeof category === "string") {
        guardrailBreakdown[category] = (guardrailBreakdown[category] ?? 0) + 1;
      }
    }
  }

  return (
    <main className="safe-area-top w-full bg-gray-50 min-h-screen px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <header className="bg-crisp-white flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
          <div className="min-w-0">
            <p className="text-slate-gray text-sm">Parent Portal</p>
            <h1 className="text-navy-blue mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              Welcome back
            </h1>
            <p className="text-slate-gray mt-3 break-words text-sm sm:text-base">
              Signed in as <strong>{user.email}</strong>
            </p>
          </div>
          <SignOutButton />
        </header>

        <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
          <h2 className="text-navy-blue text-lg font-semibold">Quick Actions</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {quickActions.map((action) => (
              <Link
                key={action.label}
                href={action.href}
                className="flex items-center justify-center gap-2 rounded-xl bg-navy-blue px-4 py-3 text-sm font-medium text-crisp-white transition hover:bg-navy-blue/90"
              >
                <span aria-hidden="true">{action.emoji}</span>
                {action.label}
              </Link>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
            <h2 className="text-navy-blue text-lg font-semibold">
              Upcoming Schedule
            </h2>
            <p className="text-slate-gray mt-3 text-sm">
              No upcoming events are listed.
            </p>
          </section>

          <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
            <h2 className="text-navy-blue text-lg font-semibold">
              Recent Activity
            </h2>
            <p className="text-slate-gray mt-3 text-sm">No recent activity.</p>
          </section>
        </div>

        <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
          <h2 className="text-navy-blue text-lg font-semibold">
            Private Self-Reflection
          </h2>
          <p className="text-slate-gray mt-1 text-sm">
            Only you can see these reflections. They are never shared with the
            court or your co-parent by default.
          </p>
          <div className="mt-4 rounded-xl border border-slate-gray/20 p-4">
            <p className="text-navy-blue text-sm font-semibold">
              Communication trends · Private to you
            </p>
            <p className="text-slate-gray mt-1 text-sm">
              {privateMetrics?.length ?? 0} flagged draft
              {(privateMetrics?.length ?? 0) === 1 ? "" : "s"} analyzed
            </p>
            {Object.keys(guardrailBreakdown).length > 0 && (
              <ul className="text-slate-gray mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {Object.entries(guardrailBreakdown).map(([category, count]) => (
                  <li key={category}>
                    {category}: {count}
                  </li>
                ))}
              </ul>
            )}
            <Link
              href="/parent-portal/communication-trends"
              className="mt-3 inline-flex rounded-lg bg-navy-blue px-4 py-2.5 text-sm font-semibold text-crisp-white transition hover:bg-navy-blue/90"
            >
              Download My Communication Trends
            </Link>
            <p className="text-slate-gray mt-2 text-xs">
              Voluntary export: this private summary is never shared with the
              court or Professional Portal by default.
            </p>
          </div>
          <ReflectionInput />
          <MoodHeatmap reflections={reflections} />
        </section>
      </div>
    </main>
  );
}
