
"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseClient } from "@/lib/supabaseClient";

export default function VoiceEnrollment() {
  const [name, setName] = useState("");
  const [transcript, setTranscript] = useState("");
  const [consent, setConsent] = useState(false);
  const [publicUse, setPublicUse] = useState(false);
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioUrlRef = useRef("");

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  function stopTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }

  function clearRecording() {
    stopTimer();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = "";
    setAudioUrl("");
    setBlob(null);
    setSeconds(0);
  }

  async function selectAudioFile(file?: File) {
    if (!file) return;

    const allowedTypes = ["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/webm"];
    const looksLikeAudio = allowedTypes.includes(file.type) || /\.(wav|mp3|m4a|webm|ogg)$/i.test(file.name);
    if (!looksLikeAudio) {
      setMessage("WAV፣ MP3፣ M4A፣ OGG ወይም WEBM የድምፅ ፋይል ምረጥ።");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setMessage("የድምፅ ፋይሉ ከ25 MB መብለጥ የለበትም።");
      return;
    }

    const url = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = Math.ceil(audio.duration);
      if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
        URL.revokeObjectURL(url);
        setMessage("የድምፅ ፋይሉ ከ1 እስከ 600 ሰከንድ መሆን አለበት።");
        return;
      }
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = url;
      setBlob(file);
      setAudioUrl(url);
      setSeconds(duration);
      setRecording(false);
      setMessage("የድምፅ ፋይሉ ተጨምሯል። ከመላክህ በፊት አዳምጠው።");
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      setMessage("የድምፅ ፋይሉን ማንበብ አልተቻለም። ሌላ ፋይል ሞክር።");
    };
    audio.src = url;
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessage("ይህ አሳሽ የድምፅ ቅጂን አይደግፍም። Chrome ተጠቀም።");
      return;
    }

    try {
      clearRecording();
      setMessage("");

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const audio = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (audio.size > 0) {
          const url = URL.createObjectURL(audio);
          audioUrlRef.current = url;
          setBlob(audio);
          setAudioUrl(url);
        } else {
          setMessage("ድምፅ አልተቀዳም። እንደገና ሞክር።");
        }

        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        stopTimer();
      };

      recorder.onerror = () => {
        setMessage("በድምፅ ቅጂ ላይ ስህተት ተፈጥሯል።");
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        stopTimer();
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);

      timerRef.current = setInterval(() => {
        setSeconds((value) => {
          if (value >= 599) {
            stopRecording();
            return 600;
          }
          return value + 1;
        });
      }, 1000);
    } catch {
      setMessage("ማይክሮፎን ፈቃድ አልተሰጠም። የChrome ፈቃድን አረጋግጥ።");
    }
  }

  function stopRecording() {
    stopTimer();

    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    } else {
      setRecording(false);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  async function saveSample() {
    if (!name.trim() || !transcript.trim() || !blob || !consent) {
      setMessage("ስም፣ ጽሑፍ፣ የድምፅ ቅጂና ፈቃድ ያስፈልጋሉ።");
      return;
    }

    if (seconds < 1 || seconds > 600) {
      setMessage("የቅጂው ጊዜ ከ1 እስከ 600 ሰከንድ መሆን አለበት።");
      return;
    }

    setLoading(true);
    setMessage("");

    let uploadedPath = "";

    try {
      const supabase = createSupabaseClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error(
          "የመግቢያ ጊዜህ አልፏል ወይም አልገባህም። እባክህ ወደ «እኔ» ገጽ ሂደህ እንደገና ግባ።"
        );
      }

      const { data: existing, error: lookupError } = await supabase
        .from("voice_profiles")
        .select("id, consent_to_voice_cloning")
        .eq("user_id", user.id)
        .maybeSingle();

      if (lookupError) throw lookupError;

      let profileId: string;

      if (existing) {
        profileId = existing.id;

        if (!existing.consent_to_voice_cloning) {
          const { error: consentError } = await supabase
            .from("voice_profiles")
            .update({
              consent_to_voice_cloning: true,
              consent_at: new Date().toISOString(),
            })
            .eq("id", existing.id);

          if (consentError) throw consentError;
        }
      } else {
        const { data, error } = await supabase
          .from("voice_profiles")
          .insert({
            user_id: user.id,
            display_name: name.trim(),
            consent_to_voice_cloning: true,
            consent_at: new Date().toISOString(),
            allow_public_use: publicUse,
          })
          .select("id")
          .single();

        if (error) throw error;
        profileId = data.id;
      }

      const fileName = blob instanceof File ? blob.name : "";
      const extension = fileName.includes(".")
        ? fileName.split(".").pop()!.toLowerCase()
        : blob.type.includes("wav")
          ? "wav"
          : blob.type.includes("mpeg")
            ? "mp3"
            : blob.type.includes("mp4")
              ? "m4a"
              : blob.type.includes("ogg")
                ? "ogg"
                : "webm";
      uploadedPath = `${user.id}/${profileId}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("voice-training-samples")
        .upload(uploadedPath, blob, {
          contentType: blob.type || "audio/webm",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { error: sampleError } = await supabase
        .from("voice_training_samples")
        .insert({
          voice_profile_id: profileId,
          user_id: user.id,
          transcript: transcript.trim(),
          audio_path: uploadedPath,
          duration_seconds: seconds,
        });

      if (sampleError) throw sampleError;

      setMessage("የድምፅ ናሙናህ ተልኳል። ለማረጋገጥ ይጠብቃል።");
      setTranscript("");
      clearRecording();
    } catch (error) {
      if (uploadedPath) {
        const supabase = createSupabaseClient();
        await supabase.storage
          .from("voice-training-samples")
          .remove([uploadedPath]);
      }

      setMessage(
        error instanceof Error ? error.message : "ድምፅ መላክ አልተቻለም።"
      );
    } finally {
      setLoading(false);
    }
  }

  const time = `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

  return (
    <section className="space-y-5 rounded-2xl bg-white p-5 shadow">
      <div>
        <label className="mb-2 block font-bold">የድምፅ ባለቤቱ ስም</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border p-3"
          placeholder="ስምህን አስገባ"
        />
      </div>

      <div>
        <label className="mb-2 block font-bold">
          የምትናገረውን ትክክለኛ ጽሑፍ አስገባ
        </label>
        <textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          rows={5}
          maxLength={1000}
          className="w-full rounded-xl border p-3 leading-8"
          placeholder="ለምሳሌ፦ ዛሬ ጥሩ ቀን ነው።"
        />
      </div>

      <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
        <label className="mb-2 block font-bold text-teal-900">
          ወይም ከስልክህ የተቀዳ ድምፅ ፋይል ምረጥ
        </label>
        <input
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
          disabled={loading || recording}
          onChange={(e) => selectAudioFile(e.target.files?.[0])}
          className="w-full rounded-xl border bg-white p-3 text-sm"
        />
        <p className="mt-2 text-xs leading-5 text-gray-600">
          WAV፣ MP3፣ M4A፣ OGG ወይም WEBM፤ ከ25 MB በታች፣ ከ1 እስከ 600 ሰከንድ።
        </p>
      </div>

      <div className="rounded-xl bg-teal-50 p-4 text-center">
        <p className="text-3xl font-bold">{time}</p>
        <p className="text-sm text-gray-600">
          {recording ? "በመቅዳት ላይ..." : "የቅጂ ጊዜ"}
        </p>
      </div>

      {!recording ? (
        <button
          onClick={startRecording}
          disabled={loading}
          className="w-full rounded-xl bg-red-600 p-4 font-bold text-white disabled:opacity-50"
        >
          ● የድምፅ ቅጂ ጀምር
        </button>
      ) : (
        <button
          onClick={stopRecording}
          className="w-full rounded-xl bg-gray-800 p-4 font-bold text-white"
        >
          ■ ቅጂውን አቁም
        </button>
      )}

      {audioUrl && (
        <div className="space-y-3 rounded-xl bg-gray-50 p-3">
          <audio controls src={audioUrl} className="w-full" />
          <button
            onClick={clearRecording}
            className="w-full rounded-xl border p-3"
          >
            ቅጂውን ሰርዝ
          </button>
        </div>
      )}

      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-1"
        />
        <span>
          ይህ የራሴ ድምፅ ነው። ድምፄ ለAI ስልጠናና የድምፅ
          ማባዛት እንዲውል ፈቃዴን እሰጣለሁ።
        </span>
      </label>

      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          type="checkbox"
          checked={publicUse}
          onChange={(e) => setPublicUse(e.target.checked)}
          className="mt-1"
        />
        <span>
          የተማረው ድምፄ ለሌሎች ተጠቃሚዎች እንዲታይና
          እንዲመረጥ እፈቅዳለሁ።
        </span>
      </label>

      <button
        onClick={saveSample}
        disabled={loading || recording || !blob}
        className="w-full rounded-xl bg-teal-700 p-4 font-bold text-white disabled:opacity-50"
      >
        {loading ? "በመላክ ላይ..." : "የድምፅ ናሙናውን ላክ"}
      </button>

      {message && (
        <p className="break-words rounded-lg bg-gray-100 p-3 text-center text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
