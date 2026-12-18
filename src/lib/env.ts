import "server-only";

const must = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`متغير البيئة ${name} غير مضبوط`);
  return v;
};

export const env = {
  supabaseUrl: () => must("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnon: () => must("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  serviceRole: () => must("SUPABASE_SERVICE_ROLE_KEY"),
  moyasarSecret: () => must("MOYASAR_SECRET_KEY"),
  moyasarWebhookSecret: () => process.env.MOYASAR_WEBHOOK_SECRET || "",
  anthropicKey: () => process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  adminEmails: () =>
    (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  trialDays: () => Number(process.env.TRIAL_DAYS || 14),
};
