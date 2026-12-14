import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "መጀመሪያ ወደ መለያህ ግባ።" },
      { status: 401 }
    );
  }

  let body: { recordingId?: string; decision?: string };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "የተሳሳተ መረጃ ተልኳል።" },
      { status: 400 }
    );
  }

  if (
    typeof body.recordingId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      body.recordingId
    ) ||
    !["approved", "rejected"].includes(body.decision ?? "")
  ) {
    return NextResponse.json(
      { error: "የሚፈለገው መረጃ ትክክል አይደለም።" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc(
    "review_community_recording",
    {
      p_recording_id: body.recordingId,
      p_decision: body.decision,
    }
  );

  if (error) {
    const m = error.message ?? "";
    let message = "ግምገማውን ማስቀመጥ አልተቻለም።";
    if (m.includes("already reviewed")) message = "ይህን ቅጂ ቀድሞ ገምግመሃል።";
    else if (m.includes("own recording")) message = "የራስህን ቅጂ መገምገም አትችልም።";
    else if (m.includes("no longer pending") || m.includes("review limit"))
      message = "የዚህ ቅጂ ግምገማ ተጠናቅቋል።";
    else if (m.includes("not found")) message = "ቅጂው አልተገኘም።";

    return NextResponse.json({ error: message }, { status: 400 });
  }

  return NextResponse.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
}
