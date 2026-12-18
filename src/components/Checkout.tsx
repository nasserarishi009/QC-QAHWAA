"use client";
import { useEffect, useRef, useState } from "react";
import "moyasar-payment-form/dist/moyasar.css";

type CafeOpt = { id: string; name: string; status: string };
type PlanOpt = { id: string; name: string; price: string; months: number; description: string | null };

/**
 * اختيار المقهى والباقة، ثم نموذج ميسر للدفع.
 * المفتاح المستخدم هنا هو المفتاح العام (publishable) فقط، والمبلغ يحدده الخادم.
 */
export const Checkout = ({ cafes, plans, initialCafe }: { cafes: CafeOpt[]; plans: PlanOpt[]; initialCafe?: string }) => {
  const [cafe, setCafe] = useState(initialCafe || cafes[0]?.id || "");
  const [plan, setPlan] = useState(plans[0]?.id || "");
  const [step, setStep] = useState<"choose" | "pay">("choose");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const pk = process.env.NEXT_PUBLIC_MOYASAR_PUBLISHABLE_KEY || "";

  const start = async () => {
    setErr("");
    if (!pk) return setErr("مفتاح ميسر العام غير مضبوط في إعدادات الموقع");
    setBusy(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cafe, plan }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "تعذّر بدء الدفع");
      setStep("pay");
      const { default: Moyasar } = await import("moyasar-payment-form");
      // ننتظر ظهور العنصر في الصفحة
      requestAnimationFrame(() =>
        Moyasar.init({
          element: ".mysr-form",
          language: "ar",
          amount: j.amount,
          currency: j.currency,
          description: j.description,
          publishable_api_key: pk,
          callback_url: j.callback_url,
          given_id: j.id,
          metadata: j.metadata,
          methods: ["creditcard"],
          supported_networks: ["mada", "visa", "mastercard"],
        }),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (step === "pay") formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [step]);

  if (!cafes.length) return <p className="mute">لا يوجد مقهى مرتبط بحسابك كمدير بعد.</p>;

  return (
    <div>
      {step === "choose" && (
        <>
          <label htmlFor="cafe">المقهى</label>
          <select id="cafe" value={cafe} onChange={(e) => setCafe(e.target.value)}>
            {cafes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.status})
              </option>
            ))}
          </select>
          <label>الباقة</label>
          <div className="grid">
            {plans.map((p) => (
              <button
                type="button"
                key={p.id}
                className={`card plan${plan === p.id ? " on" : ""}`}
                style={{ textAlign: "start", cursor: "pointer" }}
                onClick={() => setPlan(p.id)}
                aria-pressed={plan === p.id}
              >
                <h3>{p.name}</h3>
                <div className="price">{p.price} ريال</div>
                <div className="mute">{p.description}</div>
              </button>
            ))}
          </div>
          {err && <div className="msg bad">{err}</div>}
          <button className="btn" onClick={start} disabled={busy || !plan || !cafe}>
            {busy ? "…" : "المتابعة للدفع"}
          </button>
        </>
      )}
      {step === "pay" && (
        <div ref={formRef}>
          <div className="mysr-form" />
          <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => location.reload()}>
            رجوع
          </button>
        </div>
      )}
    </div>
  );
};
