import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { getCtx } from "@/lib/access";

export const dynamic = "force-dynamic";

const ROLES: Record<string, string> = { coach: "المدرب (صاحب التطبيق)", mgr: "مدير فرع", bar: "موظف" };

export default async function AccountPage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login?next=/account");
  return (
    <>
      <TopBar />
      <main className="wrap narrow">
        <div className="card">
          <h1 style={{ fontSize: 24 }}>حسابي</h1>
          <p>
            <b>{ctx.name}</b>
            <br />
            <span className="mute" dir="ltr">
              {ctx.email}
            </span>
          </p>
          <p>الدور: {ctx.role ? ROLES[ctx.role] : "بانتظار الانضمام لمقهى"}</p>
          <div className="row">
            <Link className="btn" href="/app">
              فتح التطبيق
            </Link>
            {(ctx.isOwner || ctx.role === "mgr") && (
              <Link className="btn ghost" href="/billing">
                الاشتراك والدفع
              </Link>
            )}
            {ctx.isOwner && (
              <Link className="btn ghost" href="/admin">
                لوحة الإدارة
              </Link>
            )}
          </div>
        </div>
        <div className="card row sp">
          <Link href="/update-password">تغيير كلمة المرور</Link>
          <form action="/auth/signout" method="post">
            <button className="btn ghost sm">تسجيل الخروج</button>
          </form>
        </div>
      </main>
    </>
  );
}
