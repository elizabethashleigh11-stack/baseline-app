import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/portal/session";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user, role } = await getPortalSession();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (role !== "parent") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const { data, error } = await supabase
      .from("messages")
      .update({ acknowledged_at: new Date().toISOString() })
      .eq("id", id)
      .eq("sender_id", user.id)
      .is("acknowledged_at", null)
      .select("id, acknowledged_at")
      .maybeSingle();
    if (error) throw error;
    if (data) return NextResponse.json({ message: data });

    const { data: existing, error: lookupError } = await supabase
      .from("messages")
      .select("id, acknowledged_at")
      .eq("id", id)
      .eq("sender_id", user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!existing) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }
    return NextResponse.json({ message: existing });
  } catch (error) {
    console.error("Message acknowledgment error:", error);
    return NextResponse.json(
      { error: "Unable to acknowledge this message." },
      { status: 500 }
    );
  }
}
