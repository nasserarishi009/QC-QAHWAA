import { NextResponse } from "next/server";
import { getCtx, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * كل الحسابات المسجلة في الموقع مع دور كل حساب ومقهاه.
 * للمدرب فقط. المدير يرى موظفيه من صفحة المستخدمين كالمعتاد.
 */
export const GET = async () => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json([], { status: 401 });
  if (!ctx.isOwner) return NextResponse.json([], { status: 403 });
  const db = adminClient();
  const [{ data: profs, error }, { data: mems }] = await Promise.all([
    db.from("profiles").select("id,name,email,created_at,is_admin").order("created_at", { ascending: false }).limit(2000),
    db.from("docs").select("id,data").eq("col", "members").eq("deleted", false),
  ]);
  if (error) return NextResponse.json([], { status: 500 });
  const byId = new Map((mems || []).map((m) => [m.id as string, m.data as Json]));
  const out = (profs || []).map((p) => {
    const m = byId.get(p.id) || {};
    const cafes = Array.isArray(m.cafes) ? (m.cafes as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const owner = !!p.is_admin || env.adminEmails().includes(String(p.email || "").toLowerCase());
    return {
      id: p.id,
      owner,
      name: p.name || "",
      email: p.email || "",
      at: p.created_at,
      role: typeof m.role === "string" ? m.role : "",
      pending: !owner && (!!m.pending || !byId.has(p.id)),
      cafes: m.pending && typeof m.cafe === "string" ? [m.cafe] : cafes,
    };
  });
  return NextResponse.json(out);
};
