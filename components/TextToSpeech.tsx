"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseClient } from "@/lib/supabaseClient";

const MAX_CHARS = 800;

const voices = [
  { id: "auto", name: "ነባሪ ድምፅ" },
  { id: "my-voice", name: "የእኔ ድምፅ (የተመዘገበው)" },
];

export default function TextToSpeech() {
  const [text, setText] = useState("");
  const [voice, setVoice] = useState("auto");
  const [audioUrl, setAudioUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const urlRef = useRef("");
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createSupabaseClient();
        const { data } = await supabase.rpc("is_app_admin");
        if (active) setIsAdmin(data === true);
      } catch {
        if (active) setIsAdmin(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  function clearAudio() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = "";
    blobRef.current = null;
    setAudioUrl("");
  }

  async function generateSpeech() {
    const cleanText = text.trim();

    if (!cleanText) {
      setMessage("እባክህ በአማርኛ ጽሑፍ አስገባ።");
      return;
    }

    if (cleanText.length > MAX_CHARS) {
      setMessage(`ጽሑፉ ከ${MAX_CHARS} ቁምፊዎች መብለጥ የለበትም።`);
      return;
    }

    setLoading(true);
    setMessage("");
    clearAudio();

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText, voice }),
      });

      if (!response.ok) {
        let errorText = "ድምፅ ማመንጨት አልተሳካም።";
        try {
          const result = await response.json();
          if (typeof result.error === "string") errorText = result.error;
        } catch {
          // keep the default message
        }
        throw new Error(errorText);
      }

      const blob = await response.blob();
      if (blob.size === 0) throw new Error("የድምፅ ፋይሉ አልተገኘም።");

      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      blobRef.current = blob;
      setAudioUrl(url);
      setMessage("ድምፁ ተዘጋጅቷል። አሁን ማዳመጥ ትችላለህ።");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "ስህተት ተፈጥሯል። እንደገና ሞክር።"
      );
    } finally {
      setLoading(false);
    }
  }

  async function shareAudio() {
    const blob = blobRef.current;
    if (!blob) return;

    const file = new File([blob], "amharic-voice.wav", { type: "audio/wav" });

    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "የአማርኛ ድምፅ" });
      } catch {
        // the person closed the share sheet
      }
    } else {
      setMessage("ይህ አሳሽ ማጋራትን አይደግፍም። «አውርድ» ተጠቀም።");
    }
  }

  return (
    <section className="space-y-5 rounded-2xl bg-white p-5 shadow">
      {isAdmin === false && (
        <p className="rounded-xl bg-amber-50 p-4 text-center text-sm leading-7 text-amber-900">
          ድምፅ ማመንጨት ለጊዜው ለአስተዳዳሪ ብቻ ነው የሚገኘው። ድምፅ ቅረጽ እና
          የሌሎችን ቅጂ አረጋግጥ፤ ድምፅ ማመንጨቱ ወደፊት ይከፈታል።
        </p>
      )}

      <div>
        <label
          htmlFor="amharic-text"
          className="mb-2 block font-bold text-gray-800"
        >
          የአማርኛ ጽሑፍህን እዚህ አስገባ
        </label>

        <textarea
          id="amharic-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_CHARS}
          rows={7}
          placeholder="ለምሳሌ፦ ሰላም፣ እንደምን አላችሁ?"
          className="w-full rounded-xl border border-gray-300 p-4 leading-8 outline-none focus:border-teal-700"
        />

        <p className="mt-1 text-right text-sm text-gray-500">
          {text.length}/{MAX_CHARS}
        </p>
      </div>

      <div>
        <label htmlFor="voice" className="mb-2 block font-bold text-gray-800">
          የድምፅ አይነት
        </label>

        <select
          id="voice"
          value={voice}
          onChange={(event) => setVoice(event.target.value)}
          className="w-full rounded-xl border border-gray-300 bg-white p-4"
        >
          {voices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {voice === "my-voice" && (
          <p className="mt-2 text-xs leading-6 text-gray-500">
            ይህ የተመዘገበውን ናሙናህን በመጠቀም ድምፅህን ያባዛል። መጀመሪያ
            «ድምፄ» ገጽ ላይ ድምፅህን አስመዝግብ።
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={generateSpeech}
        disabled={loading || !text.trim() || isAdmin !== true}
        className="w-full rounded-xl bg-teal-700 px-5 py-4 font-bold text-white disabled:opacity-50"
      >
        {loading ? "ድምፅ በማዘጋጀት ላይ..." : "🔊 ወደ ድምፅ ቀይር"}
      </button>

      {message && (
        <p className="break-words rounded-lg bg-gray-100 p-3 text-center text-sm">
          {message}
        </p>
      )}

      {audioUrl && (
        <div className="space-y-3 rounded-xl bg-teal-50 p-4">
          <h2 className="font-bold text-teal-900">የተዘጋጀው ድምፅ</h2>

          <audio controls src={audioUrl} className="w-full">
            አሳሽህ የድምፅ ማጫወቻን አይደግፍም።
          </audio>

          <div className="grid grid-cols-2 gap-3">
            <a
              href={audioUrl}
              download="amharic-voice.wav"
              className="rounded-xl border border-teal-700 px-4 py-3 text-center font-bold text-teal-800"
            >
              አውርድ
            </a>
            <button
              type="button"
              onClick={shareAudio}
              className="rounded-xl border border-teal-700 px-4 py-3 font-bold text-teal-800"
            >
              አጋራ
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
