import { NextResponse, type NextRequest } from "next/server";
import { getCtx, memberCafes, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** أسماء وإيميلات المستخدمين. غير المدرب يرى فقط من يشاركه نفس المقهى */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({}, { status: 401 });
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: unknown };
  const list = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x)).slice(0, 200);
  if (!list.length) return NextResponse.json({});
  const db = adminClient();

  let allowed = list;
  if (!ctx.isOwner) {
    const { data: mems } = await db.from("docs").select("id,data").eq("col", "members").in("id", list);
    allowed = (mems || [])
      .filter((m) => {
        if (m.id === ctx.userId) return true;
        const d = m.data as Json;
        const cafes = [...memberCafes(d), ...(typeof d.cafe === "string" ? [d.cafe] : [])];
        return cafes.some((c) => ctx.activeCafes.includes(c));
      })
      .map((m) => m.id);
  }
  if (!allowed.length) return NextResponse.json({});
  const { data } = await db.from("profiles").select("id,name,email").in("id", allowed);
  const out: Record<string, { name: string; email: string }> = {};
  for (const p of data || []) out[p.id] = { name: p.name || "", email: ctx.isOwner || ctx.role === "mgr" ? p.email || "" : "" };
  return NextResponse.json(out);
};
