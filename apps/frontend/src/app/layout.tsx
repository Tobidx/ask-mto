import type { Metadata } from "next";
import localFont from "next/font/local";
import { Overpass } from "next/font/google";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});
// Overpass is modelled on Highway Gothic, the typeface of North American
// road signs - the visual identity of Ask MTO is the signage itself.
const overpass = Overpass({
  subsets: ["latin"],
  variable: "--font-overpass",
  weight: ["400", "500", "600", "700", "800", "900"],
});

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  themeColor: "#00674C",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Ask MTO",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  title: "Ask MTO — Ontario G1/G2 Licensing Assistant",
  description:
    "Ask anything about Ontario G1 and G2 licensing, road tests and requirements. Answers grounded in the Official MTO Driver's Handbook, with sources, a G1 practice test, road-sign photo help, and English/French support.",
  keywords: ["G1 test", "Ontario driver's licence", "MTO handbook", "G2 road test", "DriveTest"],
  openGraph: {
    title: "Ask MTO — Ontario G1/G2 Licensing Assistant",
    description:
      "Handbook-grounded answers about Ontario licensing, plus a G1 practice test and road-sign photo help. EN/FR.",
    url: "https://ask-mto.com",
    siteName: "Ask MTO",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${overpass.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
