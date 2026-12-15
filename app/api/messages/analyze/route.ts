import { NextResponse } from "next/server";
import { analyzeDraft } from "@/lib/messages/analyzer";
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

    let body: { draft?: unknown };
    try {
      body = (await request.json()) as { draft?: unknown };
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

    const analysis = await analyzeDraft(body.draft);
    if (analysis.flagged) {
      const flagBreakdown = Object.fromEntries(
        analysis.flags.map((flag) => [flag, 1])
      );
      const { error } = await supabase.from("user_reflections").insert({
        user_id: user.id,
        analysis_date: new Date().toISOString().slice(0, 10),
        flag_count: analysis.flags.length,
        flag_breakdown: flagBreakdown,
        guardrail_categories: analysis.flags,
        tone_score: analysis.toneScore,
      });
      if (error) throw error;
    }

    return NextResponse.json({
      flagged: analysis.flagged,
      flags: analysis.flags,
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
