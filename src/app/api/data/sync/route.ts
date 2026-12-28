import { NextResponse, type NextRequest } from "next/server";
import { getCtx, visibleDoc, type DocRow } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PAGE = 1000;

/**
 * يرجع المستندات التي تغيّرت بعد `since` (أو كل المستندات إن لم يُرسل)،
 * بعد تنقيتها حسب صلاحية المستخدم.
 * `scope` يتغيّر عندما تتغير صلاحيات المستخدم، فيعيد المتصفح التحميل الكامل.
 */
export const GET = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const since = req.nextUrl.searchParams.get("since");
  const db = adminClient();
  const rows: DocRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db
      .from("docs")
      .select("col,id,data,created_by,created_at,updated_at,deleted")
      .order("updated_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (since) q = q.gt("updated_at", since);
    else q = q.eq("deleted", false);
    if (!ctx.isOwner) {
      // تصفية أولية في قاعدة البيانات، ثم التصفية الدقيقة في visibleDoc
      const cafes = ctx.activeCafes.map((c) => `"${c.replace(/"/g, "")}"`).join(",");
      // مستند عضوية المستخدم نفسه يظهر له دائماً، حتى لو كان طلبه معلقاً لمقهى لم يُفعَّل له بعد
      const mine = `and(col.eq.members,id.eq.${ctx.userId})`;
      q = q.or(cafes ? `cafe.is.null,cafe.in.(${cafes}),${mine}` : `cafe.is.null,${mine}`);
    }
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...((data as DocRow[]) || []));
    if (!data || data.length < PAGE) break;
  }

  const out = [];
  let last = since || "";
  for (const r of rows) {
    if (r.updated_at > last) last = r.updated_at;
    if (r.deleted) {
      out.push({ col: r.col, id: r.id, deleted: true });
      continue;
    }
    const v = visibleDoc(ctx, r.col, r.id, r.data, r.created_by);
    // مستند لم يعد مسموحاً: نطلب من المتصفح حذفه من العرض
    out.push(v ? { col: r.col, id: r.id, data: v } : { col: r.col, id: r.id, deleted: true });
  }

  // طلب الانضمام المعلّق جزء من النطاق: عند كتابة الرمز يتغيّر، فيعيد المتصفح التحميل الكامل
  // ويستلم اسم المقهى المطلوب (مستند المقهى نفسه لم يتغيّر فلا يأتي في التحميل الجزئي)
  const pend = ctx.member && ctx.member.pending && typeof ctx.member.cafe === "string" ? ctx.member.cafe : "";
  // تغيّر سماح المدير برؤية الموظفين يعيد التحميل الكامل عند المدرب، فتظهر البيانات أو تختفي
  const staff = [...ctx.staffCafes].sort().join(",");
  const scope = ctx.isOwner ? `owner|${staff}` : `${ctx.role}|${[...ctx.activeCafes].sort().join(",")}|${pend}|${staff}`;
  return NextResponse.json({ rows: out, cursor: last || null, scope });
};
