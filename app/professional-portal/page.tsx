import { redirect } from "next/navigation";
import { getPortalSession } from "@/lib/portal/session";
import SignOutButton from "@/app/components/SignOutButton";

const caseloadMetrics = [
  { label: "Sessions today", value: "4" },
  { label: "Follow-ups due", value: "3" },
];

const todaySchedule = [
  {
    title: "Family mediation session",
    time: "9:00 AM",
    detail: "Jordan & Alex · Video call",
  },
  {
    title: "Care plan review",
    time: "1:30 PM",
    detail: "Nguyen family · In-person",
  },
  {
    title: "Documentation block",
    time: "4:00 PM",
    detail: "Finalize shared notes and next steps",
  },
];

const followUps = [
  {
    title: "Case timeline review",
    detail: "Review the Carter family communication timeline.",
    when: "Needs review",
  },
  {
    title: "Intake reminder",
    detail: "Confirm forms before Monday's onboarding session.",
    when: "Tomorrow",
  },
];

export default async function ProfessionalPortalPage() {
  const { user, role } = await getPortalSession();

  if (!user || !role) {
    redirect("/login");
  }

  if (role === "parent") {
    redirect("/parent-portal");
  }

  return (
    <main className="safe-area-top min-h-screen w-full overflow-x-clip bg-gray-50 px-4 py-6 pt-6 sm:px-6 sm:pt-8">
      <div className="mx-auto w-full max-w-4xl min-w-0 space-y-5">
        <header className="bg-crisp-white flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
          <div className="min-w-0">
            <p className="text-slate-gray text-sm">Professional Portal</p>
            <h1 className="text-navy-blue mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              Family Vitals
            </h1>
            <p className="text-slate-gray mt-3 break-words text-sm sm:text-base">
              Signed in as <strong>{user.email}</strong>
            </p>
          </div>
          <SignOutButton />
        </header>

        <section className="space-y-3">
          <p className="max-w-prose break-words rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 [overflow-wrap:anywhere]">
            Demo caseload metrics are shown below until live professional
            reporting is connected.
          </p>
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
            {caseloadMetrics.map((metric) => (
              <article
                key={metric.label}
                className="bg-crisp-white min-w-0 rounded-2xl border border-slate-gray/25 p-5 shadow-sm"
              >
                <p className="text-slate-gray text-sm">{metric.label}</p>
                <p className="text-navy-blue mt-2 text-3xl font-semibold">
                  {metric.value}
                </p>
              </article>
            ))}
          </div>
        </section>

        <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[1.1fr_0.9fr]">
          <section className="min-w-0 space-y-5">
            <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                Demo schedule snapshot
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                Placeholder caseload data is shown here until live professional
                scheduling data is connected.
              </p>
              <ul className="mt-4 space-y-3">
                {todaySchedule.map((item) => (
                  <li
                    key={item.title}
                    className="rounded-xl border border-slate-gray/20 p-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-navy-blue text-sm font-semibold">
                          {item.title}
                        </p>
                        <p className="text-slate-gray mt-1 break-words text-sm">
                          {item.detail}
                        </p>
                      </div>
                      <span className="text-slate-gray shrink-0 text-sm">
                        {item.time}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                SLA Compliance Tracker
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                Demo service standards for active family matters.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <article className="rounded-xl border border-slate-gray/20 p-4">
                  <p className="text-slate-gray text-sm">
                    Communication response SLA
                  </p>
                  <p className="text-navy-blue mt-2 text-2xl font-semibold">
                    72 hours
                  </p>
                  <p className="text-slate-gray mt-1 text-xs">
                    Response window · Demo
                  </p>
                </article>
                <article className="rounded-xl border border-slate-gray/20 p-4">
                  <p className="text-slate-gray text-sm">Shared expense SLA</p>
                  <p className="text-navy-blue mt-2 text-2xl font-semibold">
                    30 days
                  </p>
                  <p className="text-slate-gray mt-1 text-xs">
                    Resolution window · Demo
                  </p>
                </article>
              </div>
            </section>
          </section>

          <section className="min-w-0 space-y-5">
            <article className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                Active Cases Overview
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                Demo portfolio status for attorneys, mediators, and judges.
              </p>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-navy-blue text-3xl font-semibold">12</p>
                  <p className="text-slate-gray text-sm">Active cases</p>
                </div>
                <p className="rounded-full bg-slate-gray/10 px-3 py-1.5 text-xs font-medium text-navy-blue">
                  18-month incubator · Demo
                </p>
              </div>
            </article>

            <article className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                Digital Gatekeeping Audit Log
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                Demo summary of connected school and medical record access.
              </p>
              <dl className="mt-4 space-y-3">
                <div className="flex flex-wrap justify-between gap-2 rounded-xl border border-slate-gray/20 p-3">
                  <dt className="text-navy-blue text-sm font-medium">
                    School connector
                  </dt>
                  <dd className="text-slate-gray text-sm">
                    2 authorized · Demo
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 rounded-xl border border-slate-gray/20 p-3">
                  <dt className="text-navy-blue text-sm font-medium">
                    Medical connector
                  </dt>
                  <dd className="text-slate-gray text-sm">
                    1 authorized · Demo
                  </dd>
                </div>
              </dl>
            </article>

            <article className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                One-Click Docket (PDF)
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                Preview only — live PDF export is not connected yet.
              </p>
              <button
                type="button"
                disabled
                className="bg-navy-blue text-crisp-white mt-4 cursor-not-allowed rounded-lg px-4 py-2 text-sm font-medium opacity-60"
              >
                Preview docket · Demo
              </button>
            </article>

            <section className="bg-crisp-white rounded-2xl border border-slate-gray/25 p-5 shadow-sm sm:p-6">
              <h2 className="text-navy-blue text-lg font-semibold">
                Demo follow-up queue
              </h2>
              <p className="text-slate-gray mt-1 text-sm">
                These items are sample content to shape the professional
                dashboard layout.
              </p>
              <ul className="mt-4 space-y-3">
                {followUps.map((item) => (
                  <li
                    key={item.title}
                    className="rounded-xl border border-slate-gray/20 p-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-navy-blue text-sm font-semibold">
                          {item.title}
                        </p>
                        <p className="text-slate-gray mt-1 break-words text-sm">
                          {item.detail}
                        </p>
                      </div>
                      <span className="text-slate-gray shrink-0 text-xs font-medium">
                        {item.when}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}
