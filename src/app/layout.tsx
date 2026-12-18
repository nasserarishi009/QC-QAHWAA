import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "جودة المقهى | منصة الجودة والتدريب للمقاهي المختصة",
  description: "وصفات ومعايرة يومية، قوائم جودة بصور إثبات، تدريب واختبارات، تكلفة الكوب وتقارير شهرية لصاحب المقهى.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2B1D14" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
