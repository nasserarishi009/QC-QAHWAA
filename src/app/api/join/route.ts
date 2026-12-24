import { NextResponse, type NextRequest } from "next/server";
import { getCtx, subscriptionStates, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * الانضمام لمقهى برمز دعوة. التحقق يتم هنا في الخادم
 * حتى لا تظهر رموز الدعوة في المتصفح.
 */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  const v = String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (v.length < 4) return NextResponse.json({ ok: false, msg: "اكتب رمز الدعوة" });

  const db = adminClient();
  const { data: cafes, error: qErr } = await db.from("docs").select("id,data").eq("col", "cafes").eq("deleted", false);
  if (qErr) return NextResponse.json({ ok: false, msg: "تعذّر التحقق من الرمز، حاول مرة أخرى" }, { status: 500 });
  const norm = (x: unknown) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const codeOf = (c: { data: unknown }, k: "mgr" | "bar") => norm(((c.data as Json).codes as Json | undefined)?.[k]);
  const cm = cafes?.find((c) => codeOf(c, "mgr") === v);
  const cs = cafes?.find((c) => codeOf(c, "bar") === v);

  // رمز دعوة مدرب: يُستخدم مرة واحدة ويعطي دور مدرب للمقاهي المحددة فقط
  if (!cm && !cs) {
    const { data: ti } = await db.from("docs").select("data").eq("col", "tinv").eq("id", v).eq("deleted", false).maybeSingle();
    const t = (ti?.data as Json) || null;
    if (t && !t.used) {
      if (ctx.isOwner) return NextResponse.json({ ok: false, msg: "أنت المدرب الرئيسي، ما تحتاج رمز" });
      const cur = (ctx.member || {}) as Json;
      if (!cur.pending && cur.role && cur.role !== "coach") {
        return NextResponse.json({ ok: false, msg: "حسابك مسجّل بدور آخر. اطلب من المدرب الرئيسي يغيّر دورك" });
      }
      const tc = Array.isArray(t.cafes) ? (t.cafes as string[]) : [];
      const prevC = cur.role === "coach" && Array.isArray(cur.cafes) ? (cur.cafes as string[]) : [];
      const mdata: Json = { ...cur, id: ctx.userId, role: "coach", cafes: Array.from(new Set([...prevC, ...tc])), name: cur.name || ctx.name, pending: false, cafe: null, at: Date.now(), by: "tcode" };
      const { error: e1 } = await db.from("docs").upsert({ col: "members", id: ctx.userId, data: mdata, deleted: false, created_by: ctx.userId }, { onConflict: "col,id" });
      if (e1) return NextResponse.json({ ok: false, msg: "تعذّر الحفظ، حاول مرة أخرى" }, { status: 500 });
      await db.from("docs").update({ data: { ...t, used: { id: ctx.userId, at: Date.now() } } }).eq("col", "tinv").eq("id", v);
      return NextResponse.json({ ok: true, msg: "أهلاً بك مدرباً" });
    }
  }
  if (!cm && !cs) return NextResponse.json({ ok: false, msg: "الرمز غير صحيح. تأكد منه مع مديرك" });

  const target = (cm || cs)!;
  const st = (await subscriptionStates([target.id]))[target.id];
  const cafeName = String((target.data as Json).name || "");
  const cur = (ctx.member || {}) as Json;
  // لا نخفّض دور مدير موجود
  if (!cur.pending && cur.role && cur.role !== "bar" && !cm) {
    return NextResponse.json({ ok: false, msg: "حسابك مدير بالفعل" });
  }

  const data: Json = cm
    ? {
        ...cur,
        id: ctx.userId,
        role: "mgr",
        cafes: Array.from(new Set([...((cur.role === "mgr" && Array.isArray(cur.cafes) ? cur.cafes : []) as string[]), cm.id])),
        name: cur.name || ctx.name,
        pending: false,
        cafe: null,
        at: Date.now(),
        by: "code",
      }
    : { ...cur, id: ctx.userId, pending: true, role: "bar", cafe: cs!.id, name: cur.name || ctx.name, at: Date.now() };

  const { error } = await db
    .from("docs")
    .upsert({ col: "members", id: ctx.userId, data, deleted: false, created_by: ctx.userId }, { onConflict: "col,id" });
  if (error) return NextResponse.json({ ok: false, msg: "تعذّر الحفظ، حاول مرة أخرى" }, { status: 500 });

  const note = st && !st.active ? " (اشتراك المقهى منتهي، جدّده من صفحة الاشتراك)" : "";
  return NextResponse.json({
    ok: true,
    msg: cm ? `أهلاً بك مديراً لـ ${cafeName}${note}` : `أُرسل طلبك لمدير ${cafeName}`,
  });
};
