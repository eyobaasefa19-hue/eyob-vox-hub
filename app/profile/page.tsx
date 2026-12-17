"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createSupabaseClient } from "@/lib/supabaseClient";

type MyRecording = {
  id: string;
  status: string;
  created_at: string;
  community_sentences: { text_content: string } | { text_content: string }[] | null;
};

function sentenceText(r: MyRecording) {
  const s = r.community_sentences;
  if (!s) return "";
  return Array.isArray(s) ? (s[0]?.text_content ?? "") : s.text_content;
}

const statusText: Record<string, string> = {
  pending: "ግምገማ በመጠበቅ ላይ",
  approved: "ጸድቋል",
  rejected: "ተከልክሏል",
};

export default function ProfilePage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [points, setPoints] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [recordings, setRecordings] = useState<MyRecording[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const supabase = createSupabaseClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          if (active) setMessage("መገለጫህን ለማየት መጀመሪያ ግባ።");
          return;
        }

        const { data: adminFlag } = await supabase.rpc("is_app_admin");
        if (active) setIsAdmin(adminFlag === true);

        const [ledger, recs, reviews] = await Promise.all([
          supabase.from("community_points_ledger").select("points"),
          supabase
            .from("community_recordings")
            .select("id, status, created_at, community_sentences(text_content)")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase
            .from("community_recording_reviews")
            .select("id", { count: "exact", head: true }),
        ]);

        if (ledger.error || recs.error || reviews.error) {
          throw new Error("load failed");
        }

        if (!active) return;

        setEmail(user.email ?? "");
        setPoints(
          (ledger.data ?? []).reduce((sum, row) => sum + row.points, 0)
        );
        setRecordings((recs.data ?? []) as unknown as MyRecording[]);
        setReviewCount(reviews.count ?? 0);
      } catch {
        if (active) setMessage("መረጃውን መጫን አልተቻለም።");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    const supabase = createSupabaseClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-xl">
        <header className="my-7 text-center">
          <div className="mb-3 text-5xl">👤</div>
          <h1 className="text-2xl font-bold text-teal-800">የእኔ መገለጫ</h1>
          {email && <p className="mt-2 break-all text-sm text-gray-600">{email}</p>}
        </header>

        {loading && <p className="py-8 text-center">በመጫን ላይ...</p>}

        {message && (
          <div className="rounded-xl bg-gray-100 p-5 text-center">
            <p>{message}</p>
            <Link href="/login" className="mt-3 block font-bold text-teal-800 underline">
              ወደ መግቢያ ሂድ
            </Link>
          </div>
        )}

        {!loading && !message && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white p-5 text-center shadow">
                <p className="text-3xl font-bold text-teal-800">{points}</p>
                <p className="mt-1 text-sm text-gray-600">ጠቅላላ ነጥብ</p>
              </div>
              <div className="rounded-xl bg-white p-5 text-center shadow">
                <p className="text-3xl font-bold text-teal-800">{reviewCount}</p>
                <p className="mt-1 text-sm text-gray-600">የገመገምኳቸው</p>
              </div>
            </div>

            <h2 className="mb-3 mt-8 font-bold">የላክኋቸው ቅጂዎች</h2>

            {recordings.length === 0 ? (
              <p className="rounded-xl bg-gray-100 p-5 text-center text-sm">
                ገና ቅጂ አልላክህም።{" "}
                <Link href="/record" className="font-bold text-teal-800 underline">
                  አሁን ቅረጽ
                </Link>
              </p>
            ) : (
              <ul className="space-y-3">
                {recordings.map((r) => (
                  <li key={r.id} className="rounded-xl bg-white p-4 shadow-sm">
                    <p className="leading-7">{sentenceText(r)}</p>
                    <p className="mt-2 text-xs text-gray-500">
                      {statusText[r.status] ?? r.status} ·{" "}
                      {new Date(r.created_at).toLocaleDateString("am-ET")}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {isAdmin && (
              <Link
                href="/admin"
                className="mt-8 block w-full rounded-xl bg-teal-700 p-3 text-center font-bold text-white"
              >
                🛠️ የአስተዳዳሪ ዳሽቦርድ
              </Link>
            )}

            <button
              onClick={() => void signOut()}
              className="mt-4 w-full rounded-xl border border-gray-300 p-3 font-semibold text-gray-700"
            >
              ውጣ
            </button>
          </>
        )}
      </div>
    </main>
  );
}
