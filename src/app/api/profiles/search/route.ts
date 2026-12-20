import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** بحث المدرب عن المستخدمين المسجلين بالإيميل أو الاسم */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json([], { status: 401 });
  if (!ctx.isOwner) return NextResponse.json([], { status: 403 });
  const { q } = (await req.json().catch(() => ({}))) as { q?: string };
  const term = String(q || "")
    .trim()
    .slice(0, 100)
    .replace(/[%_\\]/g, (c) => "\\" + c);
  const db = adminClient();
  const cols = "id,name,email,created_at";
  const [byEmail, byName] = term
    ? await Promise.all([
        db.from("profiles").select(cols).ilike("email", `%${term}%`).limit(20),
        db.from("profiles").select(cols).ilike("name", `%${term}%`).limit(20),
      ])
    : [await db.from("profiles").select(cols).order("created_at", { ascending: false }).limit(20), { data: [] }];
  const seen = new Set<string>();
  const out: { id: string; name: string; email: string }[] = [];
  for (const p of [...(byEmail.data || []), ...(byName.data || [])]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ id: p.id, name: p.name || "", email: p.email || "" });
  }
  return NextResponse.json(out);
};
