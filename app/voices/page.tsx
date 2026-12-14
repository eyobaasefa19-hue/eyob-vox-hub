"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseClient } from "@/lib/supabaseClient";

type VoiceProfile = {
  id: string;
  display_name: string;
  status: string;
  created_at: string;
  consent_to_voice_cloning: boolean;
  allow_public_use: boolean;
};

function statusLabel(status: string) {
  switch (status) {
    case "collecting":
      return "ናሙና በመሰብሰብ ላይ";
    case "ready":
      return "ለስልጠና ዝግጁ";
    case "training":
      return "በስልጠና ላይ";
    case "available":
      return "ለመጠቀም ዝግጁ";
    case "rejected":
      return "አልተፈቀደም";
    default:
      return "ያልታወቀ ሁኔታ";
  }
}

export default function VoicesPage() {
  const [voices, setVoices] = useState<VoiceProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const loadVoices = useCallback(async () => {
    try {
      const supabase = createSupabaseClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        setMessage("የራስህን ድምፅ ለማየት መጀመሪያ ግባ።");
        return;
      }

      const { data, error } = await supabase
        .from("voice_profiles")
        .select(
          "id, display_name, status, created_at, consent_to_voice_cloning, allow_public_use"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setVoices(data ?? []);
    } catch {
      setMessage("የድምፅ መረጃ መጫን አልተቻለም።");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  async function updateConsent(
    voice: VoiceProfile,
    changes: { consent?: boolean; publicUse?: boolean }
  ) {
    setBusyId(voice.id);
    setMessage("");

    const consent = changes.consent ?? voice.consent_to_voice_cloning;
    // Public use is only possible while cloning consent is on.
    const publicUse = consent
      ? (changes.publicUse ?? voice.allow_public_use)
      : false;

    try {
      const supabase = createSupabaseClient();

      const { error } = await supabase
        .from("voice_profiles")
        .update({
          consent_to_voice_cloning: consent,
          consent_at: consent ? new Date().toISOString() : null,
          allow_public_use: publicUse,
        })
        .eq("id", voice.id);

      if (error) throw error;

      setMessage("ቅንብርህ ተቀምጧል።");
      await loadVoices();
    } catch {
      setMessage("ቅንብሩን ማስቀመጥ አልተቻለም።");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteVoice(voice: VoiceProfile) {
    const sure = window.confirm(
      "ድምፅህና ሁሉም ናሙናዎችህ ለዘላለም ይሰረዛሉ። እርግጠኛ ነህ?"
    );
    if (!sure) return;

    setBusyId(voice.id);
    setMessage("");

    try {
      const supabase = createSupabaseClient();

      const { data: samples, error: samplesError } = await supabase
        .from("voice_training_samples")
        .select("audio_path")
        .eq("voice_profile_id", voice.id);

      if (samplesError) throw samplesError;

      const paths = (samples ?? []).map((s) => s.audio_path);

      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage
          .from("voice-training-samples")
          .remove(paths);
        if (removeError) throw removeError;
      }

      const { error } = await supabase
        .from("voice_profiles")
        .delete()
        .eq("id", voice.id);

      if (error) throw error;

      setMessage("ድምፅህና ናሙናዎችህ ተሰርዘዋል።");
      await loadVoices();
    } catch {
      setMessage("መሰረዝ አልተቻለም። እንደገና ሞክር።");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-xl">
        <header className="my-7 text-center">
          <div className="mb-3 text-5xl">🎧</div>
          <h1 className="text-2xl font-bold text-teal-800">የድምፅ ማዕከል</h1>
          <p className="mt-3 text-gray-600">
            የተመዘገበ ድምፅህንና የፈቃድ ቅንብሮችህን እዚህ ተቆጣጠር።
          </p>
        </header>

        <Link
          href="/voices/enroll"
          className="mb-6 block rounded-xl bg-teal-700 p-4 text-center font-bold text-white"
        >
          + ድምፅ አስመዝግብ / ናሙና ጨምር
        </Link>

        {loading && <p className="py-8 text-center">በመጫን ላይ...</p>}

        {!loading && voices.length === 0 && !message && (
          <div className="rounded-xl bg-gray-100 p-6 text-center">
            <p className="font-semibold">ገና ድምፅ አልተመዘገበም።</p>
            <p className="mt-2 text-sm text-gray-600">
              የመጀመሪያውን የድምፅ ናሙና ለመላክ ከላይ ያለውን ቁልፍ ተጠቀም።
            </p>
          </div>
        )}

        <div className="space-y-4">
          {voices.map((voice) => (
            <article
              key={voice.id}
              className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-gray-900">
                    {voice.display_name}
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    የተመዘገበበት፦{" "}
                    {new Date(voice.created_at).toLocaleDateString("am-ET")}
                  </p>
                </div>

                <span className="rounded-full bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800">
                  {statusLabel(voice.status)}
                </span>
              </div>

              <label className="mt-4 flex items-start gap-3 text-sm leading-6">
                <input
                  type="checkbox"
                  disabled={busyId === voice.id}
                  checked={voice.consent_to_voice_cloning}
                  onChange={(e) =>
                    void updateConsent(voice, { consent: e.target.checked })
                  }
                  className="mt-1"
                />
                <span>ድምፄ እንዲባዛ (Voice Cloning) እፈቅዳለሁ።</span>
              </label>

              <label className="mt-3 flex items-start gap-3 text-sm leading-6">
                <input
                  type="checkbox"
                  disabled={
                    busyId === voice.id || !voice.consent_to_voice_cloning
                  }
                  checked={voice.allow_public_use}
                  onChange={(e) =>
                    void updateConsent(voice, { publicUse: e.target.checked })
                  }
                  className="mt-1"
                />
                <span>ለሌሎች ተጠቃሚዎች እንዲታይና እንዲመረጥ እፈቅዳለሁ።</span>
              </label>

              <button
                onClick={() => void deleteVoice(voice)}
                disabled={busyId === voice.id}
                className="mt-4 w-full rounded-xl border border-red-300 p-3 text-sm font-semibold text-red-700 disabled:opacity-50"
              >
                ድምፄንና ናሙናዎቼን ሰርዝ
              </button>
            </article>
          ))}
        </div>

        {message && (
          <p className="mt-5 break-words rounded-lg bg-gray-100 p-3 text-center text-sm">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
