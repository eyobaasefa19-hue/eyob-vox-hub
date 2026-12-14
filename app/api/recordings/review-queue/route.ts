import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";

export async function GET() {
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

  // Recordings this reviewer already judged must not be shown again.
  const { data: mine, error: mineError } = await supabase
    .from("community_recording_reviews")
    .select("recording_id")
    .eq("reviewer_id", user.id);

  if (mineError) {
    return NextResponse.json(
      { error: "የግምገማ ታሪክህን ማንበብ አልተቻለም።" },
      { status: 500 }
    );
  }

  const reviewedIds = (mine ?? []).map((r) => r.recording_id);

  let query = supabase
    .from("community_recordings")
    .select("id, sentence_id, audio_path, created_at")
    .eq("status", "pending")
    .neq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(20);

  if (reviewedIds.length > 0) {
    query = query.not("id", "in", `(${reviewedIds.join(",")})`);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "የሚጠብቁ ቅጂዎችን ማምጣት አልተቻለም።" },
      { status: 500 }
    );
  }

  const rows = data ?? [];

  if (rows.length === 0) {
    return NextResponse.json(
      { recordings: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const sentenceIds = [...new Set(rows.map((r) => r.sentence_id))];

  const [sentencesResult, signedResult] = await Promise.all([
    supabase
      .from("community_sentences")
      .select("id, text_content, category")
      .in("id", sentenceIds),
    supabase.storage
      .from("community-recordings")
      .createSignedUrls(
        rows.map((r) => r.audio_path),
        300
      ),
  ]);

  const sentenceById = new Map(
    (sentencesResult.data ?? []).map((s) => [s.id, s])
  );
  const urlByPath = new Map(
    (signedResult.data ?? []).map((s) => [s.path, s.signedUrl])
  );

  const recordings = rows.map((row) => ({
    id: row.id,
    sentence: sentenceById.get(row.sentence_id)?.text_content ?? "",
    category: sentenceById.get(row.sentence_id)?.category ?? "",
    audioUrl: urlByPath.get(row.audio_path) ?? null,
    createdAt: row.created_at,
  }));

  return NextResponse.json(
    { recordings },
    { headers: { "Cache-Control": "no-store" } }
  );
}
