import { NextResponse } from "next/server";
import { analyzeDraft } from "@/lib/messages/analyzer";
import { getRecentApprovedMessages } from "@/lib/messages/recent";
import { getPortalSession } from "@/lib/portal/session";

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "Unknown database error.";
}

export async function GET() {
  try {
    const { supabase, user, role } = await getPortalSession();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (role !== "parent") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data, error } = await supabase
      .from("messages")
      .select("id, final_text, sent_at, sla_due_at, acknowledged_at")
      .eq("sender_id", user.id)
      .order("sent_at", { ascending: false });
    if (error) throw error;

    return NextResponse.json({ messages: data ?? [] });
  } catch (error) {
    console.error("Messages GET error:", error);
    return NextResponse.json(
      { error: "Unable to load messages." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, role } = await getPortalSession();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (role !== "parent") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: { finalText?: unknown; wasFlagged?: unknown };
    try {
      body = (await request.json()) as { finalText?: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    if (
      typeof body.finalText !== "string" ||
      !body.finalText.trim() ||
      body.finalText.length > 5000 ||
      (body.wasFlagged !== undefined && typeof body.wasFlagged !== "boolean")
    ) {
      return NextResponse.json(
        { error: "Message must contain 1 to 5,000 characters." },
        { status: 400 }
      );
    }

    const finalText = body.finalText.trim();
    const recentMessages = process.env.OPENAI_API_KEY
      ? await getRecentApprovedMessages(supabase, user.id)
      : [];
    const analysis = await analyzeDraft(finalText, recentMessages);
    if (analysis.flagged) {
      return NextResponse.json(
        {
          error: "This message needs another review before it can be sent.",
          analysis: {
            flagged: analysis.flagged,
            flags: analysis.flags,
            isIndirectQuestion: analysis.isIndirectQuestion,
            note: analysis.note,
            suggestedRewrite: analysis.suggestedRewrite,
          },
        },
        { status: 409 }
      );
    }

    let connection: {
      id: string;
      parent_a: string;
      parent_b: string;
    } | null = null;
    try {
      const { data, error } = await supabase
        .from("connections")
        .select("id, parent_a, parent_b")
        .eq("status", "active")
        .or(`parent_a.eq.${user.id},parent_b.eq.${user.id}`)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      connection = data;
    } catch (error) {
      console.error(
        "Active connection lookup failed; saving message in solo mode:",
        error
      );
    }

    const receiverId = connection
      ? connection.parent_a === user.id
        ? connection.parent_b
        : connection.parent_a
      : null;
    const sentAt = new Date();
    const slaDueAt = new Date(sentAt.getTime() + 72 * 60 * 60 * 1000);

    const { data: message, error } = await supabase
      .from("messages")
      .insert({
        connection_id: connection?.id ?? null,
        sender_id: user.id,
        receiver_id: receiverId,
        original_text: null,
        final_text: finalText,
        ai_flagged: body.wasFlagged === true,
        ai_flag_reason: null,
        status: "sent",
        sent_at: sentAt.toISOString(),
        sla_due_at: slaDueAt.toISOString(),
      })
      .select("id, final_text, sent_at, sla_due_at, acknowledged_at")
      .single();
    if (error) throw error;

    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    console.error("Messages POST error:", error);
    return NextResponse.json(
      {
        error: `Unable to save the approved message: ${getErrorMessage(error)}`,
      },
      { status: 500 }
    );
  }
}
