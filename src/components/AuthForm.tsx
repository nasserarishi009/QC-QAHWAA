"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

type Mode = "login" | "signup" | "reset" | "update";

const TITLES: Record<Mode, string> = {
  login: "تسجيل الدخول",
  signup: "إنشاء حساب جديد",
  reset: "نسيت كلمة المرور",
  update: "كلمة مرور جديدة",
};

const arError = (m: string) => {
  if (/Invalid login/i.test(m)) return "الإيميل أو كلمة المرور غير صحيحة";
  if (/Email not confirmed/i.test(m)) return "أكّد إيميلك أولاً من الرسالة التي وصلتك";
  if (/already registered/i.test(m)) return "هذا الإيميل مسجّل مسبقاً، سجّل الدخول";
  if (/at least/i.test(m)) return "كلمة المرور قصيرة، استخدم 8 أحرف على الأقل";
  if (/rate limit/i.test(m)) return "محاولات كثيرة، انتظر قليلاً ثم حاول";
  return "حدث خطأ: " + m;
};

export const AuthForm = ({ mode }: { mode: Mode }) => {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/app";
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "bad"; m: string } | null>(
    params.get("error") === "link" ? { t: "bad", m: "الرابط منتهي أو غير صالح، اطلب رابطاً جديداً" } : null,
  );

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    const name = String(f.get("name") || "").trim();
    const supabase = createClient();
    const origin = window.location.origin;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next.startsWith("/") ? next : "/app");
        router.refresh();
        return;
      }
      if (mode === "signup") {
        if (password.length < 8) throw new Error("at least 8");
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name }, emailRedirectTo: `${origin}/auth/callback?next=/app` },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/app");
          return;
        }
        setMsg({ t: "ok", m: "أرسلنا لك رسالة تأكيد على الإيميل. افتحها ثم سجّل الدخول." });
      }
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${origin}/auth/callback?next=/update-password`,
        });
        if (error) throw error;
        setMsg({ t: "ok", m: "إن كان الإيميل مسجلاً فستصلك رسالة لتغيير كلمة المرور." });
      }
      if (mode === "update") {
        if (password.length < 8) throw new Error("at least 8");
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMsg({ t: "ok", m: "تم تغيير كلمة المرور." });
        setTimeout(() => router.replace("/app"), 900);
      }
    } catch (err) {
      setMsg({ t: "bad", m: arError(err instanceof Error ? err.message : String(err)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h1 style={{ fontSize: 24 }}>{TITLES[mode]}</h1>
      <form onSubmit={submit}>
        {mode === "signup" && (
          <>
            <label htmlFor="name">الاسم</label>
            <input id="name" name="name" required autoComplete="name" />
          </>
        )}
        {mode !== "update" && (
          <>
            <label htmlFor="email">الإيميل</label>
            <input id="email" name="email" type="email" required dir="ltr" autoComplete="email" />
          </>
        )}
        {mode !== "reset" && (
          <>
            <label htmlFor="password">كلمة المرور</label>
            <input
              id="password"
              name="password"
              type="password"
              required
              dir="ltr"
              minLength={mode === "login" ? 1 : 8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </>
        )}
        {msg && <div className={`msg ${msg.t}`}>{msg.m}</div>}
        <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={busy}>
          {busy ? "…" : TITLES[mode]}
        </button>
      </form>
      <div className="row sp" style={{ marginTop: 14, fontSize: 14 }}>
        {mode === "login" && (
          <>
            <Link href="/signup">حساب جديد</Link>
            <Link href="/reset">نسيت كلمة المرور؟</Link>
          </>
        )}
        {mode === "signup" && <Link href="/login">لدي حساب، تسجيل الدخول</Link>}
        {mode === "reset" && <Link href="/login">رجوع لتسجيل الدخول</Link>}
      </div>
      {mode === "signup" && (
        <p className="mute">بعد التسجيل اكتب رمز الدعوة الذي أعطاك إياه المدرب أو مدير المقهى.</p>
      )}
    </div>
  );
};
