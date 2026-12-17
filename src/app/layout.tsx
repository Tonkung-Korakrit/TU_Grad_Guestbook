import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const graduateName = process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";
const eventTitle =
  process.env.NEXT_PUBLIC_EVENT_TITLE || "Graduation Interactive Guestbook";

export const metadata: Metadata = {
  title: `${eventTitle} | ${graduateName}`,
  description:
    "Snap a photo, leave a congratulatory message, and share memories on the live graduation guestbook.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GradBook",
  },
  icons: {
    icon: "/icons/logo-192.png",
    shortcut: "/icons/logo-192.png",
    apple: "/icons/logo-512.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#090d16",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#090d16] text-slate-100 bg-terminal-grid selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
