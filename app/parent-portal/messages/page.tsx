import Link from "next/link";
import { redirect } from "next/navigation";
import MessageComposer from "@/app/parent-portal/messages/MessageComposer";
import { getPortalSession } from "@/lib/portal/session";

export default async function ParentMessagesPage() {
  const { supabase, user, role } = await getPortalSession();
  if (!user || !role) redirect("/login");
  if (role !== "parent") redirect("/professional-portal");

  const { data, error } = await supabase
    .from("messages")
    .select("id, final_text, sent_at, sla_due_at, acknowledged_at")
    .eq("sender_id", user.id)
    .order("sent_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw error;

  const messages = (data ?? []).filter(
    (message) => typeof message.final_text === "string"
  );

  return (
    <main className="safe-area-top w-full min-h-screen bg-gray-50 px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        <header className="rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-6">
          <Link
            href="/parent-portal"
            className="text-sm font-semibold text-navy-blue underline-offset-4 hover:underline"
          >
            ← Back to Parent Portal
          </Link>
          <p className="mt-4 text-sm text-slate-gray">AI Communication Coach</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy-blue sm:text-3xl">
            New Message
          </h1>
          <p className="mt-4 rounded-xl border border-slate-gray/20 bg-slate-gray/10 p-3 text-sm leading-relaxed text-navy-blue">
            Drafts are scanned before sending. Raw drafts stay 100% private and
            are never sent or shared with the court.
          </p>
        </header>

        <MessageComposer initialMessages={messages} />
      </div>
    </main>
  );
}
