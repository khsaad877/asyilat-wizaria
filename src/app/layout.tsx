import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-cairo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "أسئلة وزارية | لعبة التحديات الثنائية",
  description:
    "تطبيق ويب تفاعلي لحظي للأسئلة والتحديات الثنائية بأقسام الكابلز والشباب والبنات — 6 ألعاب ممتعة وشات لحظي مباشرة من جوالاتكما.",
  applicationName: "أسئلة وزارية",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "أسئلة وزارية",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#070616",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme="neon_violet"
      data-scheme="dark"
      className={`${cairo.variable} dark h-full`}
    >
      <body className="cyber-bg min-h-dvh antialiased text-[var(--text-primary)] selection:bg-[var(--p1-soft)]">
        <div className="relative z-10 min-h-dvh w-full flex flex-col">
          {children}
        </div>
      </body>
    </html>
  );
}
