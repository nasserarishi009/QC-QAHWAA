import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { Checkout } from "@/components/Checkout";
import { getCtx, subscriptionStates, type SubState } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { listPlans, sar } from "@/lib/billing";

export const dynamic = "force-dynamic";

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn") : "");
const statusText = (s?: SubState) =>
  !s ? "بدون اشتراك" : s.active ? (s.trial ? `تجربة حتى ${fmtDate(s.until)}` : `فعّال حتى ${fmtDate(s.until)}`) : "منتهي";

const RESULTS: Record<string, [string, string]> = {
  paid: ["ok", "تم الدفع وتفعيل الاشتراك. شكراً لك!"],
  failed: ["bad", "لم تتم عملية الدفع. لم يُخصم شيء، حاول مرة أخرى."],
  pending: ["warn", "الدفع قيد المعالجة. سيتفعّل الاشتراك تلقائياً خلال دقائق."],
  unknown: ["bad", "لم نجد عملية الدفع."],
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login?next=/billing");

  const db = adminClient();
  let cafeIds = ctx.cafes;
  if (ctx.isOwner) {
    const { data } = await db.from("docs").select("id").eq("col", "cafes").eq("deleted", false);
    cafeIds = (data || []).map((c) => c.id);
  }
  const [{ data: cafeDocs }, states, plans, { data: pays }] = await Promise.all([
    cafeIds.length
      ? db.from("docs").select("id,data").eq("col", "cafes").in("id", cafeIds)
      : Promise.resolve({ data: [] as { id: string; data: { name?: string } }[] }),
    subscriptionStates(cafeIds),
    listPlans(),
    db.from("payments").select("id,cafe_id,amount,status,created_at,paid_at").eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(10),
  ]);
  const cafes = (cafeDocs || []).map((c) => ({
    id: c.id,
    name: String((c.data as { name?: string }).name || "مقهى"),
    status: statusText(states[c.id]),
  }));
  const canPay = ctx.isOwner || ctx.role === "mgr";
  const result = sp.result ? RESULTS[sp.result] : null;

  return (
    <>
      <TopBar />
      <main className="wrap">
        <h1>الاشتراك</h1>
        {result && <div className={`msg ${result[0]}`}>{result[1]}</div>}
        {sp.expired && <div className="msg warn">انتهى اشتراك مقهاك. {canPay ? "جدّده من هنا ليعود الفريق للتطبيق." : "تواصل مع مدير المقهى لتجديده."}</div>}

        <div className="card">
          <h2>مقاهيك</h2>
          {cafes.length ? (
            <table>
              <tbody>
                {cafes.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>
                      <span className={`tag ${states[c.id]?.active ? (states[c.id]?.trial ? "warn" : "ok") : "bad"}`}>{c.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mute">لم يُربط حسابك بمقهى بعد. افتح التطبيق واكتب رمز الدعوة.</p>
          )}
        </div>

        {canPay && cafes.length > 0 && (
          <div className="card">
            <h2>تجديد أو ترقية</h2>
            {plans.length ? (
              <Checkout
                cafes={cafes}
                initialCafe={sp.cafe}
                plans={plans.map((p) => ({ id: p.id, name: p.name, price: sar(p.price_halalas), months: p.months, description: p.description }))}
              />
            ) : (
              <p className="mute">لا توجد باقات مفعّلة.</p>
            )}
            <p className="mute">المدة الجديدة تُضاف بعد نهاية اشتراكك الحالي، فلا تخسر أي يوم.</p>
          </div>
        )}

        {!!pays?.length && (
          <div className="card scroll">
            <h2>مدفوعاتك</h2>
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>المقهى</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {pays.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.paid_at || p.created_at)}</td>
                    <td>{cafes.find((c) => c.id === p.cafe_id)?.name || p.cafe_id}</td>
                    <td>{sar(p.amount)} ريال</td>
                    <td>{p.status === "paid" ? "مدفوع" : p.status === "initiated" ? "لم يكتمل" : "فشل"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}
