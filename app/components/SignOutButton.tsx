"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";

export default function SignOutButton() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    setErrorMessage("");

    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) {
        setErrorMessage(error.message);
        return;
      }

      router.refresh();
      router.replace("/login");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to sign out."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={loading}
        className="border-slate-gray/40 text-navy-blue rounded-lg border px-3 py-2 text-sm font-medium transition hover:bg-slate-gray/10 disabled:opacity-60"
      >
        {loading ? "Signing out..." : "Sign Out"}
      </button>
      {errorMessage && (
        <p role="alert" className="max-w-56 text-right text-xs text-red-700">
          Sign out failed: {errorMessage}
        </p>
      )}
    </div>
  );
}
