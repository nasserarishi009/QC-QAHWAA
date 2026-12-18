import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getCtx } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * يجهّز عملية دفع: يحفظ المبلغ في قاعدة البيانات أولاً،
 * ثم يرجع رقم الدفعة الذي يستخدمه نموذج ميسر (given_id).
 * المبلغ يُحدد هنا في الخادم من جدول الباقات، وليس من المتصفح.
 */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { cafe, plan } = (await req.json().catch(() => ({}))) as { cafe?: string; plan?: string };
  if (!cafe || !plan) return NextResponse.json({ error: "اختر المقهى والباقة" }, { status: 400 });
  if (!ctx.isOwner && !(ctx.role === "mgr" && ctx.cafes.includes(cafe))) {
    return NextResponse.json({ error: "فقط مدير المقهى يدفع الاشتراك" }, { status: 403 });
  }
  const db = adminClient();
  const [{ data: p }, { data: c }] = await Promise.all([
    db.from("plans").select("*").eq("id", plan).eq("active", true).maybeSingle(),
    db.from("docs").select("data").eq("col", "cafes").eq("id", cafe).eq("deleted", false).maybeSingle(),
  ]);
  if (!p || !c) return NextResponse.json({ error: "الباقة أو المقهى غير موجود" }, { status: 404 });

  const id = randomUUID();
  const { error } = await db.from("payments").insert({
    id,
    user_id: ctx.userId,
    cafe_id: cafe,
    plan_id: p.id,
    amount: p.price_halalas,
    currency: "SAR",
    months: p.months,
    status: "initiated",
  });
  if (error) return NextResponse.json({ error: "تعذّر بدء الدفع" }, { status: 500 });

  const cafeName = String((c.data as { name?: string }).name || "");
  return NextResponse.json({
    id,
    amount: p.price_halalas,
    currency: "SAR",
    description: `${p.name} - ${cafeName}`.slice(0, 250),
    callback_url: `${env.siteUrl()}/billing/callback`,
    metadata: { cafe_id: cafe, plan_id: p.id, payment_ref: id },
  });
};
