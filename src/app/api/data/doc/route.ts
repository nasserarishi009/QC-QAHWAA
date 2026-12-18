import { NextResponse, type NextRequest } from "next/server";
import { checkWrite, getCtx, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const COL_RE = /^[a-z][a-z0-9_]{0,31}$/i;
const MAX_BYTES = 600_000;

type Body = { col?: string; id?: string; data?: Json };

const readBody = async (req: NextRequest): Promise<Body | null> => {
  const text = await req.text();
  if (text.length > MAX_BYTES) return null;
  try {
    return JSON.parse(text) as Body;
  } catch {
    return null;
  }
};

const handle = async (req: NextRequest, isDelete: boolean) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await readBody(req);
  const col = body?.col || "";
  const id = String(body?.id || "");
  if (!COL_RE.test(col) || !id || id.length > 200) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const next = isDelete ? null : body?.data && typeof body.data === "object" ? { ...body.data, id } : null;
  if (!isDelete && !next) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const db = adminClient();
  const { data: prevRow } = await db
    .from("docs")
    .select("data,created_by,deleted")
    .eq("col", col)
    .eq("id", id)
    .maybeSingle();
  const prev = prevRow && !prevRow.deleted ? { data: prevRow.data as Json, created_by: prevRow.created_by } : null;

  const check = checkWrite(ctx, col, id, next, prev);
  if (!check.ok) return NextResponse.json({ error: check.reason }, { status: 403 });

  if (isDelete) {
    if (!prevRow) return NextResponse.json({ ok: true });
    const { error } = await db.from("docs").update({ deleted: true, data: {} }).eq("col", col).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const { error } = await db.from("docs").upsert(
    {
      col,
      id,
      data: check.data,
      deleted: false,
      created_by: prevRow?.created_by ?? ctx.userId,
    },
    { onConflict: "col,id" },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, data: check.data });
};

export const PUT = (req: NextRequest) => handle(req, false);
export const DELETE = (req: NextRequest) => handle(req, true);
