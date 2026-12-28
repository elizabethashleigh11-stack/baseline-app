import { NextResponse } from "next/server";
import { analyzeDraft } from "@/lib/messages/analyzer";
import { getRequestedApprovedMessages } from "@/lib/messages/recent";
import { getPortalSession } from "@/lib/portal/session";

export async function POST(request: Request) {
  try {
    const { supabase, user, role } = await getPortalSession();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (role !== "parent") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: { draft?: unknown; recentMessages?: unknown };
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
      }
      body = parsed as { draft?: unknown; recentMessages?: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (
      typeof body.draft !== "string" ||
      !body.draft.trim() ||
      body.draft.length > 5000
    ) {
      return NextResponse.json(
        { error: "Draft must contain 1 to 5,000 characters." },
        { status: 400 }
      );
    }

    let recentMessages: string[] = [];
    if (body.recentMessages !== undefined) {
      const requestedMessages = await getRequestedApprovedMessages(
        supabase,
        user.id,
        body.recentMessages
      );
      if (!requestedMessages) {
        return NextResponse.json(
          {
            error:
              "Recent messages must contain at most five approved messages from your recent history.",
          },
          { status: 400 }
        );
      }
      recentMessages = requestedMessages;
    }

    const analysis = await analyzeDraft(body.draft, recentMessages);
    if (analysis.flagged) {
      try {
        const { error } = await supabase.from("user_reflections").insert({
          user_id: user.id,
          guardrail_categories: analysis.flags,
          tone_score: analysis.toneScore,
        });
        if (error) {
          console.error("Unable to record private message analysis:", error);
        }
      } catch (error) {
        console.error("Unable to record private message analysis:", error);
      }
    }

    return NextResponse.json({
      flagged: analysis.flagged,
      flags: analysis.flags,
      isIndirectQuestion: analysis.isIndirectQuestion,
      note: analysis.note,
      suggestedRewrite: analysis.suggestedRewrite,
    });
  } catch (error) {
    console.error("Message analysis error:", error);
    return NextResponse.json(
      { error: "Unable to analyze this draft right now." },
      { status: 500 }
    );
  }
}
