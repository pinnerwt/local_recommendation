import type { Metadata } from "next";
import "./globals.css";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import HeroSceneLoader from "./components/HeroSceneLoader";

export const metadata: Metadata = {
  metadataBase: new URL("https://thisisallyouneed.com"),
  title: "This Is All You Need — AI-Powered Browsing Copilot",
  description:
    "An AI-powered Chrome extension that learns your browsing patterns, surfaces relevant content, and automates your workflow — without ever stealing your focus.",
  openGraph: {
    title: "This Is All You Need — AI-Powered Browsing Copilot",
    description:
      "An AI-powered Chrome extension that learns your browsing patterns, surfaces relevant content, and automates your workflow.",
    type: "website",
    url: "https://thisisallyouneed.com",
    siteName: "This Is All You Need",
  },
  twitter: {
    card: "summary_large_image",
    title: "This Is All You Need — AI-Powered Browsing Copilot",
    description:
      "An AI-powered Chrome extension that learns your browsing patterns, surfaces relevant content, and automates your workflow.",
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>
        <HeroSceneLoader />
        <Header />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
