import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { confirmPayment } from "@/lib/billing";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Webhook من ميسر (احتياط لو أغلق المستخدم الصفحة قبل الرجوع).
 * لا نثق بمحتوى الطلب: نتحقق من الرمز السري، ثم نجلب الدفعة من ميسر مباشرة.
 */
export const POST = async (req: NextRequest) => {
  const body = (await req.json().catch(() => null)) as { secret_token?: string; data?: { id?: string } } | null;
  const secret = env.moyasarWebhookSecret();
  if (!secret || !body?.secret_token || !same(body.secret_token, secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const id = body.data?.id;
  if (id) await confirmPayment(id);
  return NextResponse.json({ ok: true });
};
