import { NextResponse, type NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCtx } from "@/lib/access";

export const dynamic = "force-dynamic";

let cached: string | null = null;

/**
 * يقرأ التطبيق الأصلي (legacy/app.html) كما هو بتصميمه ووظائفه،
 * ويضيف قبله سكربت الجسر الذي يربطه بالخادم.
 * التعديل الوحيد على الكود الأصلي: التحقق من رمز الدعوة صار في الخادم.
 */
const loadApp = async () => {
  if (cached && process.env.NODE_ENV === "production") return cached;
  let html = await readFile(path.join(process.cwd(), "legacy", "app.html"), "utf8");
  html = html.replace(
    /function useCode\(\)\{[\s\S]*?\n\}/,
    () => `function useCode(){
  const v=($('wc-c')?.value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return flash('اكتب رمز الدعوة');
  window.__qcJoin(v).then(r=>{flash(r.msg||'');if(r.ok){$('wc-c')?.blur();render()}}).catch(()=>flash('تعذّر التحقق من الرمز، حاول مرة أخرى'));
}`,
  );
  cached = html;
  return html;
};

const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

export const GET = async (req: NextRequest) => {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/login?next=/app", req.url));
  // عضو في مقهى لكن اشتراك مقاهيه كلها منتهي
  if (!ctx.isOwner && ctx.cafes.length && !ctx.activeCafes.length) {
    return NextResponse.redirect(new URL("/billing?expired=1", req.url));
  }
  const html = await loadApp();
  const me = { id: ctx.userId, name: ctx.name, email: ctx.email, owner: ctx.isOwner };
  const inject = `<script>window.__QC_ME=${safeJson(me)};</script><script src="/bridge.js"></script>\n<script>`;
  const i = html.indexOf("<script>");
  const out = i < 0 ? html : html.slice(0, i) + inject + html.slice(i + "<script>".length);
  return new NextResponse(out, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
};
