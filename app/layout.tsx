
import type { Metadata } from "next";
import "./globals.css";
import NavBar from "@/components/NavBar";

export const metadata: Metadata = {
  title: "Amharic Voice Corpus Hub",
  description:
    "የአማርኛ ድምፅ ማሰባሰቢያና ማረጋገጫ መድረክ።",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="am">
      <body className="amharic-text">
        {children}
        <NavBar />
      </body>
    </html>
  );
}
