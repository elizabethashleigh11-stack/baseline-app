"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type MessageAnalysis = {
  flagged: boolean;
  flags: string[];
  isIndirectQuestion: boolean;
  note: string;
  suggestedRewrite: string;
};

type MessageRecord = {
  id: string;
  final_text: string | null;
  sent_at: string | null;
  sla_due_at: string | null;
  acknowledged_at: string | null;
};

const flaggedDemo =
  "You're literally always late. Just tell me when you are actually showing up today.";
const logisticalDemo =
  "What time should we plan for soccer pickup on Thursday?";
const indirectDemo = "Talk her out of going? Doesn't she play on the team?";
const privacyNote =
  "Communication must remain strictly logistical. Emotional or subjective framing has been removed to protect your court record.";

function formatTimestamp(value: string | null) {
  if (!value) return "Sent time unavailable";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function SlaBadge({ message }: { message: MessageRecord }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (message.acknowledged_at) {
    return (
      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
        Acknowledged
      </span>
    );
  }

  const remaining = message.sla_due_at
    ? new Date(message.sla_due_at).getTime() - now
    : 0;
  const hours = Math.ceil(remaining / (60 * 60 * 1000));
  if (remaining <= 0) {
    return (
      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
        SLA overdue
      </span>
    );
  }

  const color =
    remaining <= 24 * 60 * 60 * 1000
      ? "bg-amber-100 text-amber-800"
      : "bg-emerald-100 text-emerald-800";
  const label =
    hours >= 24
      ? `${Math.floor(hours / 24)}d ${hours % 24}h remaining`
      : `${hours}h remaining`;

  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${color}`}>
      {label}
    </span>
  );
}

export default function MessageComposer({
  initialMessages,
}: {
  initialMessages: MessageRecord[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [analysis, setAnalysis] = useState<MessageAnalysis | null>(null);
  const [originalDraft, setOriginalDraft] = useState("");
  const [messages, setMessages] = useState(initialMessages);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  async function reviewDraft() {
    if (!draft.trim()) {
      setErrorMessage("Write a message before reviewing it.");
      return;
    }

    setBusy(true);
    setErrorMessage("");
    setAnalysis(null);
    try {
      const response = await fetch("/api/messages/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draft,
          recentMessages: messages
            .map((message) => message.final_text)
            .filter(
              (text): text is string =>
                typeof text === "string" && !!text.trim()
            )
            .slice(0, 5),
        }),
      });
      const payload = (await response.json()) as
        | MessageAnalysis
        | { error?: string };
      if (!response.ok || !("flagged" in payload)) {
        throw new Error(
          "error" in payload ? payload.error : "Unable to review this draft."
        );
      }

      if (payload.flagged) {
        setOriginalDraft(draft);
        setAnalysis(payload);
      } else {
        await sendMessage(draft);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to review this draft."
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(finalText: string, wasFlagged = false) {
    const response = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ finalText, wasFlagged }),
    });
    const payload = (await response.json()) as
      | { message: MessageRecord }
      | { error?: string; analysis?: MessageAnalysis };
    if (!response.ok || !("message" in payload)) {
      if ("analysis" in payload && payload.analysis) {
        setOriginalDraft(finalText);
        setAnalysis(payload.analysis);
      }
      throw new Error(
        "error" in payload && payload.error
          ? payload.error
          : `Unable to save the approved message (HTTP ${response.status}).`
      );
    }
    setMessages((current) => [
      payload.message,
      ...current.filter((message) => message.id !== payload.message.id),
    ]);
    setDraft("");
    setAnalysis(null);
    setOriginalDraft("");
    router.refresh();
  }

  async function acceptRewrite() {
    if (!analysis) return;
    setBusy(true);
    setErrorMessage("");
    try {
      await sendMessage(analysis.suggestedRewrite, true);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to send this rewrite."
      );
    } finally {
      setBusy(false);
    }
  }

  async function acknowledge(messageId: string) {
    setErrorMessage("");
    try {
      const response = await fetch(
        `/api/messages/${encodeURIComponent(messageId)}/acknowledge`,
        { method: "POST" }
      );
      const payload = (await response.json()) as
        | { message: { id: string; acknowledged_at: string | null } }
        | { error?: string };
      if (!response.ok || !("message" in payload)) {
        throw new Error(
          "error" in payload ? payload.error : "Unable to acknowledge message."
        );
      }
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? { ...message, acknowledged_at: payload.message.acknowledged_at }
            : message
        )
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to acknowledge message."
      );
    }
  }

  return (
    <>
      <section className="rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-navy-blue">New message</h2>
        <p className="mt-1 text-sm text-slate-gray">
          Try a sample or write a concise, child-focused message.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setDraft(flaggedDemo);
              setErrorMessage("");
            }}
            className="rounded-xl border border-slate-gray/40 px-3 py-2 text-left text-sm font-medium text-navy-blue transition hover:bg-slate-gray/10"
          >
            Try flagged draft
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(logisticalDemo);
              setErrorMessage("");
            }}
            className="rounded-xl border border-slate-gray/40 px-3 py-2 text-left text-sm font-medium text-navy-blue transition hover:bg-slate-gray/10"
          >
            Try logistical draft
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(indirectDemo);
              setErrorMessage("");
            }}
            className="rounded-xl border border-slate-gray/40 px-3 py-2 text-left text-sm font-medium text-navy-blue transition hover:bg-slate-gray/10"
          >
            Try passive-aggressive draft
          </button>
        </div>
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void reviewDraft();
          }}
        >
          <label
            htmlFor="message-draft"
            className="mb-2 block text-sm font-medium text-navy-blue"
          >
            Your message
          </label>
          <textarea
            ref={textareaRef}
            id="message-draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={5}
            maxLength={5000}
            placeholder="Write a logistical message..."
            className="w-full resize-y rounded-xl border border-slate-gray/40 bg-crisp-white p-3 text-base text-navy-blue outline-none transition placeholder:text-slate-gray focus:border-navy-blue focus:ring-2 focus:ring-navy-blue/20 sm:text-sm"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-gray">
              {draft.length}/5,000 characters
            </span>
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              className="rounded-xl bg-navy-blue px-5 py-3 text-sm font-semibold text-crisp-white transition hover:bg-navy-blue/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Reviewing..." : "Review & Send"}
            </button>
          </div>
        </form>
        {errorMessage && !analysis?.flagged && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">
            {errorMessage}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-gray/25 bg-crisp-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-navy-blue">
          Sent logistical messages
        </h2>
        {messages.length === 0 ? (
          <p className="mt-3 text-sm text-slate-gray">
            Your sent messages will appear here.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {messages.map((message) => (
              <li
                key={message.id}
                className="rounded-xl border border-slate-gray/20 p-4"
              >
                <p className="whitespace-pre-wrap break-words text-sm text-navy-blue">
                  {message.final_text}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-gray">
                    {formatTimestamp(message.sent_at)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <SlaBadge message={message} />
                    {!message.acknowledged_at && (
                      <button
                        type="button"
                        onClick={() => void acknowledge(message.id)}
                        className="rounded-full border border-slate-gray/40 px-3 py-1 text-xs font-semibold text-navy-blue transition hover:bg-slate-gray/10"
                      >
                        👍 Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {analysis?.flagged && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-blue/50 p-4 backdrop-blur-sm"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="coach-title"
            className="my-4 w-full max-w-xl rounded-2xl bg-crisp-white p-5 pb-24 shadow-2xl sm:p-7 sm:pb-24"
          >
            <h2 id="coach-title" className="text-2xl font-bold text-navy-blue">
              Baseline Coach
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-gray">
              Logistical Translation Required
            </p>

            <div className="mt-5">
              <h3 className="text-sm font-semibold text-navy-blue">
                Your Original Draft
              </h3>
              <blockquote className="mt-2 border-l-2 border-slate-gray/40 pl-3 text-sm italic text-slate-gray">
                “{originalDraft}”
              </blockquote>
            </div>

            <div className="mt-4">
              <h3 className="text-sm font-semibold text-navy-blue">
                Flags Detected
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {analysis.flags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded-full bg-slate-gray/10 px-3 py-1 text-xs font-semibold text-navy-blue"
                  >
                    {flag}
                  </span>
                ))}
              </div>
            </div>

            <p className="mt-4 rounded-xl bg-slate-gray/10 p-3 text-sm leading-relaxed text-slate-gray">
              {privacyNote}
            </p>

            {analysis.isIndirectQuestion && (
              <p className="mt-4 rounded-xl border border-slate-gray/25 p-3 text-sm leading-relaxed text-navy-blue">
                {analysis.note} Before sending, confirm: Do you need specific
                logistical information? If so, use the direct rewrite below.
              </p>
            )}

            <div className="mt-4 rounded-xl border-2 border-navy-blue/20 bg-crisp-white p-4">
              <h3 className="text-sm font-semibold text-navy-blue">
                Suggested Logistical Rewrite
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-navy-blue">
                {analysis.suggestedRewrite}
              </p>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              {errorMessage && (
                <p
                  role="alert"
                  aria-live="assertive"
                  className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 sm:col-span-3"
                >
                  {errorMessage}
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void acceptRewrite()}
                className="rounded-xl bg-navy-blue px-3 py-3 text-sm font-semibold text-crisp-white transition hover:bg-navy-blue/90 disabled:opacity-60 sm:col-span-3"
              >
                Accept Rewrite &amp; Send
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setAnalysis(null);
                  setErrorMessage("");
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }}
                className="rounded-xl border border-navy-blue px-3 py-2.5 text-sm font-semibold text-navy-blue transition hover:bg-slate-gray/10"
              >
                Edit My Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setAnalysis(null);
                  setErrorMessage("");
                }}
                className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-gray transition hover:bg-slate-gray/10"
              >
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
