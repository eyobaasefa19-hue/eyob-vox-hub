"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseClient } from "@/lib/supabaseClient";

type Stats = {
  users: number;
  recordings_pending: number;
  recordings_approved: number;
  recordings_rejected: number;
  reviews_total: number;
  voice_profiles: number;
  voice_consented: number;
  tts_requests_24h: number;
  points_total: number;
};

type Recording = {
  id: string;
  user_id: string;
  user_email: string | null;
  sentence: string;
  status: string;
  created_at: string;
  audio_path: string | null;
};

type TopUser = { user_id: string; user_email: string | null; points: number };

const filters = [
  { value: "pending", label: "በመጠበቅ ላይ" },
  { value: "approved", label: "የጸደቁ" },
  { value: "rejected", label: "የተከለከሉ" },
  { value: "all", label: "ሁሉም" },
];

const statusText: Record<string, string> = {
  pending: "በመጠበቅ ላይ",
  approved: "ጸድቋል",
  rejected: "ተከልክሏል",
};

export default function AdminPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [top, setTop] = useState<TopUser[]>([]);
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [denied, setDenied] = useState(false);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  const loadAll = useCallback(async (status: string) => {
    const supabase = createSupabaseClient();
    setLoading(true);
    setMessage("");

    const [s, r, t] = await Promise.all([
      supabase.rpc("admin_dashboard_stats"),
      supabase.rpc("admin_list_recordings", {
        p_status: status === "all" ? null : status,
        p_limit: 50,
      }),
      supabase.rpc("admin_top_points", { p_limit: 20 }),
    ]);

    const error = s.error ?? r.error ?? t.error;
    if (error) {
      if (error.message.includes("Not an admin") || error.message.includes("JWT")) {
        setDenied(true);
      } else {
        setMessage("መረጃውን መጫን አልተቻለም።");
      }
      setLoading(false);
      return;
    }

    setStats(s.data as Stats);
    const rows = (r.data ?? []) as Recording[];
    setRecordings(rows);

    const paths = rows.map((x) => x.audio_path).filter((p): p is string => !!p);
    if (paths.length > 0) {
      const { data: signed } = await supabase.storage
        .from("community-recordings")
        .createSignedUrls(paths, 300);
      const map: Record<string, string> = {};
      (signed ?? []).forEach((item) => {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
      });
      setAudioUrls(map);
    } else {
      setAudioUrls({});
    }
    setTop((t.data ?? []) as TopUser[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll(filter);
  }, [filter, loadAll]);

  async function setStatus(recordingId: string, status: string) {
    setBusyId(recordingId);
    setMessage("");
    try {
      const supabase = createSupabaseClient();
      const { error } = await supabase.rpc("admin_set_recording_status", {
        p_recording_id: recordingId,
        p_status: status,
      });
      if (error) throw error;
      setMessage("ውሳኔው ተቀምጧል።");
      await loadAll(filter);
    } catch {
      setMessage("ውሳኔውን ማስቀመጥ አልተቻለም።");
    } finally {
      setBusyId(null);
    }
  }

  if (denied) {
    return (
      <main className="min-h-screen px-4 py-16 text-center">
        <p className="text-lg font-bold">ይህ ገጽ ለአስተዳዳሪዎች ብቻ ነው።</p>
        <p className="mt-3 text-sm text-gray-600">
          አስተዳዳሪ ከሆንክ ከ«እኔ» ገጽ ውጣና እንደገና ግባ።
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-xl">
        <header className="my-6 text-center">
          <h1 className="text-2xl font-bold text-teal-800">የአስተዳዳሪ ዳሽቦርድ</h1>
        </header>

        {loading && !stats && <p className="py-8 text-center">በመጫን ላይ...</p>}

        {stats && (
          <section className="grid grid-cols-2 gap-3">
            <Card label="ተጠቃሚዎች" value={stats.users} />
            <Card label="ጠቅላላ ነጥብ" value={stats.points_total} />
            <Card label="በመጠበቅ ላይ ያሉ ቅጂዎች" value={stats.recordings_pending} />
            <Card label="የጸደቁ ቅጂዎች" value={stats.recordings_approved} />
            <Card label="የተከለከሉ ቅጂዎች" value={stats.recordings_rejected} />
            <Card label="ጠቅላላ ግምገማዎች" value={stats.reviews_total} />
            <Card label="የድምፅ መገለጫዎች" value={stats.voice_profiles} />
            <Card label="ድምፅ ለመባዛት ፈቃድ" value={stats.voice_consented} />
            <Card label="ባለፉት 24 ሰዓታት የድምፅ ጥያቄ" value={stats.tts_requests_24h} />
          </section>
        )}

        <h2 className="mb-3 mt-8 font-bold">ቅጂዎች</h2>

        <div className="mb-4 flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`rounded-full px-4 py-2 text-sm ${
                filter === f.value
                  ? "bg-teal-700 text-white"
                  : "border border-gray-300 text-gray-700"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {!loading && recordings.length === 0 && (
          <p className="rounded-xl bg-gray-100 p-5 text-center text-sm">ምንም ቅጂ የለም።</p>
        )}

        <ul className="space-y-3">
          {recordings.map((r) => (
            <li key={r.id} className="rounded-xl bg-white p-4 shadow-sm">
              <p className="leading-7">{r.sentence}</p>
              {r.audio_path && audioUrls[r.audio_path] && (
                <audio
                  controls
                  preload="none"
                  src={audioUrls[r.audio_path]}
                  className="mt-3 w-full"
                />
              )}
              <p className="mt-2 break-all text-xs text-gray-500">
                {r.user_email ?? r.user_id} · {statusText[r.status] ?? r.status} ·{" "}
                {new Date(r.created_at).toLocaleDateString("am-ET")}
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  disabled={busyId === r.id || r.status === "approved"}
                  onClick={() => void setStatus(r.id, "approved")}
                  className="rounded-lg bg-teal-700 p-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  አጽድቅ
                </button>
                <button
                  disabled={busyId === r.id || r.status === "rejected"}
                  onClick={() => void setStatus(r.id, "rejected")}
                  className="rounded-lg border border-red-300 p-2 text-sm font-semibold text-red-700 disabled:opacity-40"
                >
                  ከልክል
                </button>
              </div>
            </li>
          ))}
        </ul>

        <h2 className="mb-3 mt-8 font-bold">ከፍተኛ ነጥብ ያላቸው</h2>
        <ul className="divide-y rounded-xl bg-white shadow-sm">
          {top.length === 0 && <li className="p-4 text-sm text-gray-500">ገና ነጥብ የለም።</li>}
          {top.map((u) => (
            <li key={u.user_id} className="flex items-center justify-between gap-3 p-4 text-sm">
              <span className="break-all">{u.user_email ?? u.user_id}</span>
              <span className="font-bold text-teal-800">{u.points}</span>
            </li>
          ))}
        </ul>

        {message && (
          <p className="mt-5 break-words rounded-lg bg-gray-100 p-3 text-center text-sm">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}

function Card({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white p-4 text-center shadow">
      <p className="text-2xl font-bold text-teal-800">{value}</p>
      <p className="mt-1 text-xs text-gray-600">{label}</p>
    </div>
  );
}
