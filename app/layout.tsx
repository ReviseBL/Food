import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Co dziś jemy?",
  description: "Wspólne wybieranie miejsca na lunch dla zespołu.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl">
      <head>
        <link rel="preload" href="/fonts/inter-400.woff" as="font" type="font/woff" crossOrigin="" />
        <link rel="preload" href="/fonts/inter-display-800.woff" as="font" type="font/woff" crossOrigin="" />
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
