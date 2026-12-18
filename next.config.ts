import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ملف التطبيق الأصلي يُقرأ من القرص في الخادم، فنضمّه لحزمة Vercel
  outputFileTracingIncludes: {
    "/app": ["./legacy/**"],
  },
  // التطبيق الأصلي يعرض الصور من /_blob/<id>
  async rewrites() {
    return [{ source: "/_blob/:id", destination: "/api/assets/:id" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
