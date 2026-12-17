import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vercel limits a function response to ~4.5 MB. 800 Amharic characters is
// roughly one minute of 24 kHz WAV audio, which stays below that limit.
const MAX_CHARS = 800;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const WINDOW_MINUTES = 10;
const MAX_REQUESTS_PER_WINDOW = 10;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const serviceUrl = process.env.TTS_SERVICE_URL;
  const serviceToken = process.env.TTS_SERVICE_TOKEN;

  if (!serviceUrl || !serviceToken || !serviceUrl.startsWith("https://")) {
    return fail("የድምፅ አገልግሎቱ ገና አልተዘጋጀም።", 503);
  }

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return fail("መጀመሪያ ወደ መለያህ ግባ።", 401);
  }

  // Speech generation is limited to admins for now (no paid GPU yet).
  const { data: isAdmin } = await supabase.rpc("is_app_admin");
  if (isAdmin !== true) {
    return fail(
      "ድምፅ ማመንጨት ለጊዜው ለአስተዳዳሪ ብቻ ነው የሚገኘው።",
      403
    );
  }

  let body: { text?: unknown; voice?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail("የተላከው መረጃ ትክክል አይደለም።", 400);
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const useMyVoice = body.voice === "my-voice";

  if (!text) return fail("እባክህ የአማርኛ ጽሑፍ አስገባ።", 400);
  if (text.length > MAX_CHARS) {
    return fail(`ጽሑፉ ከ${MAX_CHARS} ቁምፊዎች መብለጥ የለበትም።`, 400);
  }

  // Rate limit: count this user's recent requests.
  const since = new Date(
    Date.now() - WINDOW_MINUTES * 60 * 1000
  ).toISOString();

  const { count, error: countError } = await supabase
    .from("tts_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);

  if (countError) return fail("ጥያቄውን ማረጋገጥ አልተቻለም።", 500);

  if ((count ?? 0) >= MAX_REQUESTS_PER_WINDOW) {
    return fail("ብዙ ጥያቄ ልከሃል። ጥቂት ደቂቃ ቆይተህ እንደገና ሞክር።", 429);
  }

  const form = new FormData();
  form.append("text", text);

  if (useMyVoice) {
    // RLS guarantees we can only read this user's own profile and samples.
    const { data: profile, error: profileError } = await supabase
      .from("voice_profiles")
      .select("id, consent_to_voice_cloning")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError) return fail("የድምፅ መገለጫህን ማንበብ አልተቻለም።", 500);
    if (!profile) return fail("መጀመሪያ ድምፅህን አስመዝግብ።", 400);
    if (!profile.consent_to_voice_cloning) {
      return fail("ድምፅህ እንዲባዛ ፈቃድ አልሰጠህም።", 403);
    }

    const { data: samples, error: samplesError } = await supabase
      .from("voice_training_samples")
      .select("audio_path, transcript, duration_seconds")
      .eq("voice_profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (samplesError || !samples?.length) {
      return fail("ለድምፅህ ናሙና አልተገኘም። መጀመሪያ ናሙና ላክ።", 400);
    }

    // Best reference: a clip of 3-15 seconds; otherwise the shortest one.
    const good = samples.filter(
      (s) =>
        typeof s.duration_seconds === "number" &&
        s.duration_seconds >= 3 &&
        s.duration_seconds <= 15
    );
    const sample =
      good[0] ??
      [...samples].sort(
        (a, b) => (a.duration_seconds ?? 999) - (b.duration_seconds ?? 999)
      )[0];

    const { data: file, error: downloadError } = await supabase.storage
      .from("voice-training-samples")
      .download(sample.audio_path);

    if (downloadError || !file) {
      return fail("የድምፅ ናሙናህን ማምጣት አልተቻለም።", 500);
    }

    form.append("ref_text", sample.transcript);
    form.append("ref_audio", file, "reference");
  }

  // Log before generating so failed/abusive calls also count.
  const { error: logError } = await supabase.from("tts_requests").insert({
    kind: useMyVoice ? "clone" : "preset",
    char_count: text.length,
  });
  if (logError) return fail("ጥያቄውን መመዝገብ አልተቻለም።", 500);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);

  let response: Response;
  try {
    response = await fetch(`${serviceUrl.replace(/\/$/, "")}/v1/tts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceToken}`,
        "ngrok-skip-browser-warning": "1",
      },
      body: form,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return fail(
      timedOut
        ? "የድምፅ ጥያቄው ብዙ ጊዜ ወስዷል። እንደገና ሞክር።"
        : "የድምፅ አገልጋዩን ማግኘት አልተቻለም።",
      timedOut ? 504 : 502
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    return fail("ድምፅ ማመንጨት አልተሳካም። እንደገና ሞክር።", 502);
  }

  const audio = await response.arrayBuffer();

  if (audio.byteLength === 0 || audio.byteLength > MAX_AUDIO_BYTES) {
    return fail("የተመረተው ድምፅ ትክክል አይደለም። ጽሑፉን አሳጥረህ ሞክር።", 502);
  }

  return new Response(audio, {
    headers: {
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
    },
  });
}
