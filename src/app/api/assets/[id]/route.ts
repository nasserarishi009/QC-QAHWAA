import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** عرض صورة محفوظة، فقط لمن يملك صلاحية على المقهى */
export const GET = async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await getCtx();
  if (!ctx) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await params;
  const raw = decodeURIComponent(id);
  if (!/^[A-Za-z0-9_-]+__(p-)?[0-9a-f-]{36}$/.test(raw)) return new NextResponse("not found", { status: 404 });
  const [cafe, name] = raw.split("__");
  const priv = name.startsWith("p-");
  if (priv ? !ctx.staffCafes.includes(cafe) : !ctx.isOwner && !ctx.activeCafes.includes(cafe)) return new NextResponse("forbidden", { status: 403 });

  const { data, error } = await adminClient().storage.from("photos").download(`${cafe}/${raw}`);
  if (error || !data) return new NextResponse("not found", { status: 404 });
  return new NextResponse(data, {
    headers: { "content-type": data.type || "image/jpeg", "cache-control": priv ? "private, no-store" : "private, max-age=86400" },
  });
};
