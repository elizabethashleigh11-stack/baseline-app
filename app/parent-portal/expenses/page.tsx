import Link from "next/link";
import { redirect } from "next/navigation";
import ExpenseLedger from "@/app/parent-portal/expenses/ExpenseLedger";
import styles from "@/app/parent-portal/expenses/expenses.module.css";
import { getPortalSession } from "@/lib/portal/session";

export default async function ParentExpensesPage() {
  const { supabase, user, role } = await getPortalSession();
  if (!user || !role) redirect("/login");
  if (role !== "parent") redirect("/professional-portal");

  const { data: connection, error } = await supabase
    .from("connections")
    .select("id, parent_a, parent_b")
    .eq("status", "active")
    .or(`parent_a.eq.${user.id},parent_b.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;

  const receiverId = connection
    ? connection.parent_a === user.id
      ? connection.parent_b
      : connection.parent_a
    : null;

  return (
    <main
      className={`${styles.page} safe-area-top min-h-screen w-full bg-gray-50 px-4 pb-24 pt-6 sm:px-6 sm:pt-8`}
    >
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <header className={`${styles.noPrint} rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-6`}>
          <Link
            href="/parent-portal"
            className="text-sm font-semibold text-navy-blue underline-offset-4 hover:underline"
          >
            ← Back to Parent Portal
          </Link>
          <p className="mt-4 text-sm text-slate-gray">Parent Portal</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy-blue sm:text-3xl">
            No-Chat Expense Ledger
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-gray">
            Track structured child-related expenses, receipts, and 30-day
            response deadlines.
          </p>
        </header>

        <ExpenseLedger
          userId={user.id}
          connectionId={connection?.id ?? null}
          receiverId={receiverId}
        />
      </div>
    </main>
  );
}
