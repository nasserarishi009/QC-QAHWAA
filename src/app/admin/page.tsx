import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { getCtx, memberCafes, subscriptionStates, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { listPlans, sar } from "@/lib/billing";
import { env } from "@/lib/env";
import { extendCafeAction, savePlanAction, setCafeEndAction, toggleAdminAction } from "./actions";

export const dynamic = "force-dynamic";

const fmt = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn") : "—");
const ROLES: Record<string, string> = { coach: "مدرب", mgr: "مدير", bar: "موظف" };

export default async function AdminPage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login?next=/admin");
  if (!ctx.isOwner) redirect("/account");

  const db = adminClient();
  const [{ data: cafeDocs }, { data: memberDocs }, { data: profiles }, { data: pays }, plans] = await Promise.all([
    db.from("docs").select("id,data,created_at").eq("col", "cafes").eq("deleted", false),
    db.from("docs").select("id,data").eq("col", "members").eq("deleted", false),
    db.from("profiles").select("id,email,name,is_admin,created_at").order("created_at", { ascending: false }).limit(500),
    db.from("payments").select("*").order("created_at", { ascending: false }).limit(50),
    listPlans(true),
  ]);
  const cafes = (cafeDocs || []).map((c) => ({ id: c.id, name: String((c.data as Json).name || "مقهى"), created: c.created_at }));
  const states = await subscriptionStates(cafes.map((c) => c.id));
  const cafeName = (id: string) => cafes.find((c) => c.id === id)?.name || id;
  const members = new Map((memberDocs || []).map((m) => [m.id, m.data as Json]));
  const admins = env.adminEmails();

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const paid = (pays || []).filter((p) => p.status === "paid");
  const monthRevenue = paid.filter((p) => p.paid_at && new Date(p.paid_at) >= monthStart).reduce((a, p) => a + p.amount, 0);
  const activeCount = cafes.filter((c) => states[c.id]?.active && !states[c.id]?.trial).length;
  const trialCount = cafes.filter((c) => states[c.id]?.active && states[c.id]?.trial).length;

  return (
    <>
      <TopBar />
      <main className="wrap">
        <h1>لوحة الإدارة</h1>
        <section className="grid">
          <div className="card stat">
            <span className="mute">المقاهي</span>
            <b>{cafes.length}</b>
          </div>
          <div className="card stat">
            <span className="mute">اشتراك مدفوع فعّال</span>
            <b>{activeCount}</b>
          </div>
          <div className="card stat">
            <span className="mute">في فترة التجربة</span>
            <b>{trialCount}</b>
          </div>
          <div className="card stat">
            <span className="mute">إيراد هذا الشهر</span>
            <b>{sar(monthRevenue)} ريال</b>
          </div>
          <div className="card stat">
            <span className="mute">المستخدمون</span>
            <b>{profiles?.length || 0}</b>
          </div>
        </section>

        <div className="card scroll">
          <h2>اشتراكات المقاهي</h2>
          <p className="mute">المقاهي تُضاف من داخل التطبيق (زر إضافة مقهى). كل مقهى جديد يبدأ بتجربة {env.trialDays()} يوماً.</p>
          <table>
            <thead>
              <tr>
                <th>المقهى</th>
                <th>الحالة</th>
                <th>ينتهي</th>
                <th>تمديد</th>
                <th>تاريخ محدد</th>
              </tr>
            </thead>
            <tbody>
              {cafes.map((c) => {
                const s = states[c.id];
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>
                      <span className={`tag ${s?.active ? (s.trial ? "warn" : "ok") : "bad"}`}>
                        {s?.active ? (s.trial ? "تجربة" : "فعّال") : "منتهي"}
                      </span>
                    </td>
                    <td>{fmt(s?.until)}</td>
                    <td>
                      <form action={extendCafeAction} className="inline">
                        <input type="hidden" name="cafe" value={c.id} />
                        <select name="days" defaultValue="30" aria-label="مدة التمديد">
                          <option value="7">7 أيام</option>
                          <option value="14">14 يوم</option>
                          <option value="30">30 يوم</option>
                          <option value="90">90 يوم</option>
                          <option value="365">سنة</option>
                        </select>
                        <button className="btn sm">تمديد</button>
                      </form>
                    </td>
                    <td>
                      <form action={setCafeEndAction} className="inline">
                        <input type="hidden" name="cafe" value={c.id} />
                        <input type="date" name="end" required aria-label="تاريخ الانتهاء" />
                        <button className="btn ghost sm">حفظ</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
              {!cafes.length && (
                <tr>
                  <td colSpan={5} className="mute">
                    لا توجد مقاهٍ بعد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card scroll">
          <h2>المستخدمون</h2>
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الإيميل</th>
                <th>الدور</th>
                <th>المقاهي</th>
                <th>التسجيل</th>
                <th>صلاحية الإدارة</th>
              </tr>
            </thead>
            <tbody>
              {(profiles || []).map((p) => {
                const m = members.get(p.id) || null;
                const envAdmin = admins.includes((p.email || "").toLowerCase());
                const isAdmin = envAdmin || p.is_admin;
                const role = isAdmin ? "مدرب" : m?.pending ? "بانتظار الموافقة" : m?.role ? ROLES[String(m.role)] : "بدون مقهى";
                const cs = memberCafes(m);
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td dir="ltr" style={{ textAlign: "end" }}>
                      {p.email}
                    </td>
                    <td>{role}</td>
                    <td>{cs.map(cafeName).join("، ") || (m?.pending && typeof m.cafe === "string" ? `طلب: ${cafeName(m.cafe)}` : "—")}</td>
                    <td>{fmt(p.created_at)}</td>
                    <td>
                      {envAdmin ? (
                        <span className="mute">من الإعدادات</span>
                      ) : p.id === ctx.userId ? (
                        <span className="mute">أنت</span>
                      ) : (
                        <form action={toggleAdminAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="value" value={p.is_admin ? "0" : "1"} />
                          <button className="btn ghost sm">{p.is_admin ? "إلغاء" : "منح"}</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mute">إضافة المدراء والموظفين للمقاهي تتم من صفحة «المستخدمون» داخل التطبيق أو برموز الدعوة.</p>
        </div>

        <div className="card scroll">
          <h2>الباقات والأسعار</h2>
          <table>
            <thead>
              <tr>
                <th>الرمز</th>
                <th>الاسم</th>
                <th>الوصف</th>
                <th>السعر (ريال)</th>
                <th>الأشهر</th>
                <th>الترتيب</th>
                <th>مفعّلة</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {[...plans, null].map((p) => (
                <tr key={p?.id || "new"}>
                  <td colSpan={8} style={{ padding: 0 }}>
                    <form action={savePlanAction} className="row" style={{ padding: "8px 0", flexWrap: "nowrap" }}>
                      <input name="id" defaultValue={p?.id} placeholder="جديد" readOnly={!!p} dir="ltr" style={{ width: 90 }} aria-label="رمز الباقة" />
                      <input name="name" defaultValue={p?.name} placeholder="اسم الباقة" aria-label="الاسم" />
                      <input name="description" defaultValue={p?.description || ""} placeholder="وصف قصير" aria-label="الوصف" />
                      <input name="price" type="number" step="0.01" min="1" defaultValue={p ? p.price_halalas / 100 : ""} style={{ width: 100 }} aria-label="السعر" />
                      <input name="months" type="number" min="1" defaultValue={p?.months || 1} style={{ width: 70 }} aria-label="الأشهر" />
                      <input name="sort" type="number" defaultValue={p?.sort || 0} style={{ width: 60 }} aria-label="الترتيب" />
                      <input name="active" type="checkbox" defaultChecked={p ? p.active : true} style={{ width: 22, minHeight: 22 }} aria-label="مفعّلة" />
                      <button className="btn sm">{p ? "حفظ" : "إضافة"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mute">تغيير السعر يطبق على المدفوعات الجديدة فقط.</p>
        </div>

        <div className="card scroll">
          <h2>آخر المدفوعات</h2>
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>المقهى</th>
                <th>الباقة</th>
                <th>المبلغ</th>
                <th>الحالة</th>
                <th>رقم ميسر</th>
              </tr>
            </thead>
            <tbody>
              {(pays || []).map((p) => (
                <tr key={p.id}>
                  <td>{fmt(p.paid_at || p.created_at)}</td>
                  <td>{cafeName(p.cafe_id)}</td>
                  <td>{plans.find((x) => x.id === p.plan_id)?.name || p.plan_id}</td>
                  <td>{sar(p.amount)} ريال</td>
                  <td>
                    <span className={`tag ${p.status === "paid" ? "ok" : p.status === "initiated" ? "" : "bad"}`}>
                      {p.status === "paid" ? "مدفوع" : p.status === "initiated" ? "لم يكتمل" : p.status}
                    </span>
                  </td>
                  <td dir="ltr" className="mute" style={{ fontSize: 12 }}>
                    {p.id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
