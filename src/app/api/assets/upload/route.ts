import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getCtx } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX = 3 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** رفع صورة (إثبات الجودة، صورة الميزان…) إلى Supabase Storage */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const cafe = (req.headers.get("x-cafe") || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!cafe || (!ctx.isOwner && !ctx.activeCafes.includes(cafe))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  // صورة خاصة (كرت صحي أو إقامة): لمن يرى بيانات الموظفين فقط
  const priv = req.headers.get("x-private") === "1";
  if (priv && !ctx.staffCafes.includes(cafe)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const type = req.headers.get("content-type") || "";
  if (!TYPES.includes(type)) return NextResponse.json({ error: "bad type" }, { status: 400 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > MAX) return NextResponse.json({ error: "too large" }, { status: 413 });

  const id = `${cafe}__${priv ? "p-" : ""}${randomUUID()}`;
  const { error } = await adminClient()
    .storage.from("photos")
    .upload(`${cafe}/${id}`, buf, { contentType: type, upsert: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id });
};
