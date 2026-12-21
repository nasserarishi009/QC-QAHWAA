import { NextResponse, type NextRequest } from "next/server";
import { getCtx, type Json } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Msg = { role: "user" | "assistant"; content: string };

/** نفس منطق التطبيق: خدمة المساعد مفعّلة للمقهى؟ */
const aiEnabled = (cafe: Json | null): boolean => {
  const mods = cafe?.mods as Record<string, { st?: string; until?: number }> | undefined;
  const x = mods?.ai;
  if (!x || x.st === "off") return false;
  if (x.st === "trial") return Date.now() < Number(x.until || 0);
  return true;
};

// حد بسيط للطلبات لكل مستخدم (داخل نفس نسخة الخادم)
const hits = new Map<string, number[]>();
const limited = (id: string) => {
  const now = Date.now();
  const list = (hits.get(id) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(id, list);
  return list.length > 12;
};

/**
 * مساعد القهوة: مفتاح Anthropic يبقى في الخادم فقط.
 * يرجع النص كتدفق (stream) نصي عادي.
 */
export const POST = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const key = env.anthropicKey();
  if (!key) return NextResponse.json({ error: "not_configured" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { messages?: Msg[]; cafe?: string } | null;
  const messages = (body?.messages || [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-14)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 20_000) }));
  if (!messages.length || messages[0].role !== "user") return NextResponse.json({ error: "bad request" }, { status: 400 });

  if (!ctx.isOwner) {
    const cafeId = String(body?.cafe || "");
    if (!ctx.activeCafes.includes(cafeId)) return NextResponse.json({ error: "not_granted" }, { status: 403 });
    const { data } = await adminClient().from("docs").select("data").eq("col", "cafes").eq("id", cafeId).maybeSingle();
    if (!aiEnabled((data?.data as Json) || null)) return NextResponse.json({ error: "not_granted" }, { status: 403 });
  }
  if (limited(ctx.userId)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model: env.anthropicModel(), max_tokens: 1500, stream: true, messages }),
  });
  if (!upstream.ok || !upstream.body) {
    const status = upstream.status === 429 ? 429 : 502;
    let detail = "";
    try {
      const j = (await upstream.json()) as { error?: { type?: string; message?: string } };
      detail = `${upstream.status} ${j.error?.type || ""}: ${j.error?.message || ""}`.slice(0, 300);
    } catch {
      detail = String(upstream.status);
    }
    console.error("anthropic upstream error", detail);
    return NextResponse.json({ error: status === 429 ? "rate_limited" : "upstream", detail }, { status });
  }

  // نحوّل أحداث SSE من Anthropic إلى نص خام
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buf = "";
  const stream = upstream.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buf += decoder.decode(chunk, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5).trim());
            if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
              controller.enqueue(encoder.encode(ev.delta.text));
            }
          } catch {
            // سطر غير مكتمل أو غير JSON
          }
        }
      },
    }),
  );
  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
};
