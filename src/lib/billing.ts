import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export type Plan = {
  id: string;
  name: string;
  description: string | null;
  price_halalas: number;
  months: number;
  active: boolean;
  sort: number;
};

export const listPlans = async (all = false): Promise<Plan[]> => {
  let q = adminClient().from("plans").select("*").order("sort");
  if (!all) q = q.eq("active", true);
  const { data } = await q;
  return (data as Plan[]) || [];
};

export const sar = (halalas: number) => (halalas / 100).toLocaleString("ar-SA-u-nu-latn", { maximumFractionDigits: 2 });

type MoyasarPayment = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  metadata?: Record<string, string> | null;
};

/** يجلب الدفعة من ميسر بالمفتاح السري (لا نثق بما يرسله المتصفح) */
export const fetchMoyasarPayment = async (id: string): Promise<MoyasarPayment | null> => {
  const auth = Buffer.from(`${env.moyasarSecret()}:`).toString("base64");
  const res = await fetch(`https://api.moyasar.com/v1/payments/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Basic ${auth}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return (await res.json()) as MoyasarPayment;
};

/** تمديد اشتراك مقهى. يبدأ من تاريخ الانتهاء الحالي إن كان في المستقبل */
export const extendCafe = async (cafeId: string, opts: { months?: number; days?: number; planId?: string | null; note?: string }) => {
  const db = adminClient();
  const { data: cur } = await db.from("cafe_subscriptions").select("current_period_end").eq("cafe_id", cafeId).maybeSingle();
  const base = new Date(Math.max(Date.now(), cur ? new Date(cur.current_period_end).getTime() : 0));
  if (opts.months) base.setMonth(base.getMonth() + opts.months);
  if (opts.days) base.setDate(base.getDate() + opts.days);
  const { error } = await db.from("cafe_subscriptions").upsert(
    {
      cafe_id: cafeId,
      current_period_end: base.toISOString(),
      plan_id: opts.planId ?? null,
      note: opts.note ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "cafe_id" },
  );
  if (error) throw new Error(error.message);
  return base;
};

/**
 * يتحقق من دفعة في ميسر ويفعّل الاشتراك مرة واحدة فقط.
 * يُستدعى من صفحة الرجوع بعد الدفع ومن الـ Webhook، والنتيجة نفسها.
 */
export const confirmPayment = async (paymentId: string): Promise<"paid" | "failed" | "pending" | "unknown"> => {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return "unknown";
  const db = adminClient();
  const { data: row } = await db.from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (!row) return "unknown";
  if (row.status === "paid") return "paid";

  const p = await fetchMoyasarPayment(paymentId);
  if (!p) return "pending";
  if (p.status !== "paid" && p.status !== "captured") {
    if (p.status === "failed") await db.from("payments").update({ status: "failed", raw: p }).eq("id", paymentId);
    return p.status === "failed" ? "failed" : "pending";
  }
  // نطابق المبلغ والعملة مع ما حفظناه نحن، لا مع ما أرسله المتصفح
  if (p.amount !== row.amount || p.currency !== row.currency) {
    await db.from("payments").update({ status: "mismatch", raw: p }).eq("id", paymentId);
    return "failed";
  }
  // تحديث شرطي: إن سبقنا طلب آخر لا نمدد مرتين
  const { data: claimed } = await db
    .from("payments")
    .update({ status: "paid", paid_at: new Date().toISOString(), raw: p })
    .eq("id", paymentId)
    .neq("status", "paid")
    .select("id");
  if (claimed?.length) {
    await extendCafe(row.cafe_id, { months: row.months, planId: row.plan_id, note: `دفعة ميسر ${paymentId}` });
  }
  return "paid";
};
