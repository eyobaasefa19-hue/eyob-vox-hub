"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "መነሻ", icon: "🏠" },
  { href: "/tts", label: "ድምፅ", icon: "🗣️" },
  { href: "/record", label: "ቅረጽ", icon: "🎙️" },
  { href: "/validate", label: "አረጋግጥ", icon: "✅" },
  { href: "/voices", label: "ድምፄ", icon: "🎧" },
  { href: "/profile", label: "እኔ", icon: "👤" },
];

export default function NavBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="ዋና ዝርዝር"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white"
    >
      <ul className="mx-auto flex max-w-xl justify-around">
        {items.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex flex-col items-center py-2 text-xs ${
                  active ? "font-bold text-teal-800" : "text-gray-600"
                }`}
              >
                <span className="text-xl leading-none">{item.icon}</span>
                <span className="mt-1">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
