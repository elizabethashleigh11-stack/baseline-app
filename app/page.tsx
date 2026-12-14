import Link from "next/link";

export default function Home() {
  return (
    <main className="bg-crisp-white text-navy-blue flex min-h-screen items-center px-4 py-10 sm:px-6">
      <section className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-gray/35 bg-white p-6 shadow-sm sm:p-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Baseline
        </h1>
        <p className="mt-3 text-base text-slate-gray sm:text-lg">
          Establish a new normal.
        </p>
        <p className="mt-2 max-w-2xl text-sm text-slate-gray sm:text-base">
          A structured co-parenting workflow for clear communication, shared
          schedules, and accountable decisions.
        </p>
        <nav className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/login"
            className="bg-navy-blue text-crisp-white rounded-lg px-4 py-2 text-center font-medium"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="border-slate-gray text-navy-blue rounded-lg border px-4 py-2 text-center font-medium"
          >
            Create an Account
          </Link>
        </nav>
      </section>
    </main>
  );
}
