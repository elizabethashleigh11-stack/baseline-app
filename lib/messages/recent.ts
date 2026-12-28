import type { SupabaseClient } from "@supabase/supabase-js";

export async function getRecentApprovedMessages(
  supabase: SupabaseClient,
  userId: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("final_text")
    .eq("sender_id", userId)
    .not("final_text", "is", null)
    .order("sent_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(5);
  if (error) throw error;

  return (data ?? [])
    .map((message) => message.final_text)
    .filter((text): text is string => typeof text === "string" && !!text.trim());
}

export async function getRequestedApprovedMessages(
  supabase: SupabaseClient,
  userId: string,
  requested: unknown
): Promise<string[] | null> {
  if (
    !Array.isArray(requested) ||
    requested.length > 5 ||
    requested.some(
      (message: unknown) =>
        typeof message !== "string" || !message.trim() || message.length > 5000
    )
  ) {
    return null;
  }
  if (requested.length === 0) return [];

  const approvedMessages = await getRecentApprovedMessages(supabase, userId);
  if (requested.some((message: string) => !approvedMessages.includes(message))) {
    return null;
  }
  return approvedMessages.filter((message) => requested.includes(message));
}
