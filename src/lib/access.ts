import "server-only";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export type Json = Record<string, unknown>;
export type DocRow = {
  col: string;
  id: string;
  data: Json;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
};

export type Ctx = {
  userId: string;
  email: string;
  name: string;
  isOwner: boolean;
  /** مستند العضوية في التطبيق (members) إن وُجد */
  member: Json | null;
  role: "coach" | "mgr" | "bar" | null;
  /** المقاهي التي ينتمي لها المستخدم */
  cafes: string[];
  /** المقاهي التي ينتمي لها واشتراكها فعّال */
  activeCafes: string[];
  /** المقاهي التي يرى المستخدم بيانات موظفيها الخاصة: المدير دائماً، والمدرب إذا سمح المدير */
  staffCafes: string[];
};

const asArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** المقاهي التي يغطيها مستند عضوية */
export const memberCafes = (m: Json | null): string[] => {
  if (!m || m.pending) return [];
  const list = asArr(m.cafes);
  if (typeof m.cafe === "string" && !list.includes(m.cafe)) list.push(m.cafe);
  return list;
};

/** حالة اشتراك المقهى: فعّال حتى تاريخ، أو تجربة، أو منتهي */
export type SubState = { active: boolean; until: string | null; trial: boolean };

export const subscriptionStates = async (cafeIds: string[]): Promise<Record<string, SubState>> => {
  const out: Record<string, SubState> = {};
  if (!cafeIds.length) return out;
  const db = adminClient();
  const [{ data: subs }, { data: cafes }] = await Promise.all([
    db.from("cafe_subscriptions").select("cafe_id,current_period_end").in("cafe_id", cafeIds),
    db.from("docs").select("id,created_at").eq("col", "cafes").in("id", cafeIds),
  ]);
  const now = Date.now();
  for (const id of cafeIds) {
    const s = subs?.find((x) => x.cafe_id === id);
    if (s) {
      out[id] = { active: new Date(s.current_period_end).getTime() > now, until: s.current_period_end, trial: false };
      continue;
    }
    const c = cafes?.find((x) => x.id === id);
    const end = c ? new Date(c.created_at).getTime() + env.trialDays() * 864e5 : 0;
    out[id] = { active: end > now, until: end ? new Date(end).toISOString() : null, trial: true };
  }
  return out;
};

/** المقاهي التي سمح مديرها للمدرب برؤية بيانات الموظفين */
const sharedStaffCafes = async (): Promise<string[]> => {
  const { data } = await adminClient()
    .from("docs")
    .select("id")
    .eq("col", "cafes")
    .eq("deleted", false)
    .eq("data->>shareStaff", "true");
  return (data || []).map((x) => x.id as string);
};

/** يرجع سياق المستخدم الحالي، أو null إن لم يسجل الدخول */
export const getCtx = async (): Promise<Ctx | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const db = adminClient();
  const [{ data: profile }, { data: mdoc }] = await Promise.all([
    db.from("profiles").select("name,is_admin,email").eq("id", user.id).maybeSingle(),
    db.from("docs").select("data").eq("col", "members").eq("id", user.id).eq("deleted", false).maybeSingle(),
  ]);
  const email = (user.email || "").toLowerCase();
  const isOwner = !!profile?.is_admin || env.adminEmails().includes(email);
  const member = (mdoc?.data as Json) || null;
  const cafes = memberCafes(member);
  const states = await subscriptionStates(cafes);
  const role = isOwner ? "coach" : member && !member.pending ? ((member.role as Ctx["role"]) ?? "bar") : null;
  const activeCafes = cafes.filter((c) => states[c]?.active);
  const shared = role === "coach" ? await sharedStaffCafes() : [];
  const staffCafes = isOwner ? shared : role === "coach" ? activeCafes.filter((c) => shared.includes(c)) : role === "mgr" ? activeCafes : [];
  return {
    userId: user.id,
    email,
    name: profile?.name || (user.user_metadata?.name as string) || email.split("@")[0],
    isOwner,
    member,
    role,
    cafes,
    activeCafes,
    staffCafes,
  };
};

// ---------------------------------------------------------------------
// قواعد القراءة: ماذا يرى كل مستخدم من المستندات
// ---------------------------------------------------------------------

const intersects = (a: string[], b: string[]) => a.some((x) => b.includes(x));

/** يرجع المستند بعد التنقية، أو null إن لم يكن مسموحاً */
export const visibleDoc = (ctx: Ctx, col: string, id: string, data: Json, createdBy: string | null): Json | null => {
  // سجل الموظفين الخاص: قبل أي قاعدة أخرى، حتى المدرب الرئيسي يحتاج سماح مدير المقهى
  if (col === "emp") return typeof data.cafe === "string" && ctx.staffCafes.includes(data.cafe) ? data : null;
  if (ctx.isOwner) return data;
  // رموز دعوة المدربين: يراها المدرب الرئيسي فقط
  if (col === "tinv") return null;
  const my = ctx.activeCafes;
  if (col === "cafes") {
    if (!my.includes(id)) {
      // صاحب طلب معلّق يرى اسم المقهى الذي طلب الانضمام له فقط
      const m = ctx.member;
      if (m && m.pending && m.cafe === id) return { id, name: data.name };
      return null;
    }
    // رموز الدعوة: المدير يرى رمز الموظفين فقط، والموظف لا يرى أي رمز
    const codes = (data.codes as Json) || {};
    const clean: Json = { ...data };
    if (ctx.role === "mgr") clean.codes = codes.bar ? { bar: codes.bar } : {};
    else delete clean.codes;
    return clean;
  }
  if (col === "members") {
    if (id === ctx.userId) return data;
    const theirs = memberCafes(data);
    const pendingFor = data.pending && typeof data.cafe === "string" ? [data.cafe] : [];
    // طلبات الانضمام المعلقة تظهر لمدير ذلك المقهى فقط
    if (pendingFor.length) return ctx.role === "mgr" && intersects(pendingFor, my) ? data : null;
    return intersects(theirs, my) ? data : null;
  }
  if (typeof data.cafe === "string") return my.includes(data.cafe) ? data : null;
  if (Array.isArray(data.cafes)) return intersects(asArr(data.cafes), my) ? data : null;
  // مستندات عامة بلا مقهى (مثل القوالب): يراها الأعضاء المفعّلون فقط
  if (createdBy === ctx.userId) return data;
  return my.length ? data : null;
};

// ---------------------------------------------------------------------
// قواعد الكتابة
// ---------------------------------------------------------------------

export type WriteCheck = { ok: true; data: Json } | { ok: false; reason: string };

export const checkWrite = (
  ctx: Ctx,
  col: string,
  id: string,
  next: Json | null, // null = حذف
  prev: { data: Json; created_by: string | null } | null,
): WriteCheck => {
  const deny = (reason: string): WriteCheck => ({ ok: false, reason });
  if (col === "emp") {
    const can = (d: Json) => typeof d.cafe === "string" && ctx.staffCafes.includes(d.cafe);
    if ((prev && !can(prev.data)) || (next && !can(next))) return deny("بيانات الموظفين خاصة بمدير المقهى");
    return { ok: true, data: next ?? {} };
  }
  if (ctx.isOwner) {
    // السماح برؤية بيانات الموظفين قرار مدير المقهى، فلا يغيّره المدرب
    if (col === "cafes" && next) return { ok: true, data: { ...next, shareStaff: prev?.data.shareStaff } };
    return { ok: true, data: next ?? {} };
  }
  const my = ctx.activeCafes;
  if (col === "tinv") return deny("رموز المدربين للمدرب الرئيسي فقط");

  if (col === "cafes") {
    if (!next || !prev) return deny("فقط المدرب يضيف أو يحذف المقاهي");
    if (!my.includes(id)) return deny("غير مسموح");
    // المدرب المدعو يعدّل إعدادات المقهى (cfg) فقط، والباقي يبقى كما هو
    if (ctx.role === "coach") return { ok: true, data: { ...prev.data, cfg: next.cfg ?? prev.data.cfg } };
    if (ctx.role !== "mgr") return deny("غير مسموح");
    if (!prev.data.mgrEdit && next.name !== prev.data.name) {
      // تغيير الاسم يحتاج صلاحية تعديل من المدرب
      next = { ...next, name: prev.data.name };
    }
    const prevCodes = (prev.data.codes as Json) || {};
    const nextCodes = (next.codes as Json) || {};
    // حقول يملكها المدرب فقط
    const safe: Json = {
      ...next,
      mods: prev.data.mods,
      mgrEdit: prev.data.mgrEdit,
      codes: { ...prevCodes, ...(nextCodes.bar ? { bar: nextCodes.bar } : {}) },
    };
    return { ok: true, data: safe };
  }

  if (col === "members") {
    if (!next) {
      if (id === ctx.userId) return deny("لا يمكنك حذف حسابك من هنا");
      if (ctx.role !== "mgr" || !prev) return deny("غير مسموح");
      const theirs = [...memberCafes(prev.data), ...(typeof prev.data.cafe === "string" ? [prev.data.cafe] : [])];
      if (!theirs.length || !theirs.every((c) => my.includes(c))) return deny("غير مسموح");
      if (prev.data.role && prev.data.role !== "bar") return deny("لا يمكن حذف مدير");
      return { ok: true, data: {} };
    }
    if (id === ctx.userId) {
      // المستخدم يحدّث مستنده: لا يغيّر دوره ولا مقاهيه بنفسه
      if (!prev || prev.data.pending) {
        // لا نمسح طلب الانضمام لمقهى إذا أعاد المتصفح كتابة المستند
        const keep = prev && typeof prev.data.cafe === "string" ? { cafe: prev.data.cafe, role: "bar" } : {};
        return { ok: true, data: { id, pending: true, at: next.at ?? Date.now(), name: next.name ?? "", ...keep } };
      }
      return { ok: true, data: { ...next, role: prev.data.role, cafes: prev.data.cafes, cafe: prev.data.cafe, pending: prev.data.pending } };
    }
    // المدير يقبل موظفاً أو يعدّل بياناته
    if (ctx.role !== "mgr") return deny("غير مسموح");
    if (next.role && next.role !== "bar") return deny("المدير يضيف موظفين فقط");
    const target = asArr(next.cafes);
    if (!target.length || !target.every((c) => my.includes(c))) return deny("مقهى غير مسموح");
    if (prev) {
      const was = [...memberCafes(prev.data), ...(typeof prev.data.cafe === "string" ? [prev.data.cafe] : [])];
      if (prev.data.role && prev.data.role !== "bar" && !prev.data.pending) return deny("غير مسموح");
      if (was.length && !intersects(was, my)) return deny("غير مسموح");
    }
    return { ok: true, data: { ...next, role: "bar" } };
  }

  // باقي المجموعات
  const prevCafe = prev && typeof prev.data.cafe === "string" ? prev.data.cafe : null;
  if (prevCafe && !my.includes(prevCafe)) return deny("غير مسموح");
  if (next && typeof next.cafe === "string") {
    if (!my.includes(next.cafe)) return deny("مقهى غير مسموح");
    return { ok: true, data: next };
  }
  if (next && Array.isArray(next.cafes)) return deny("غير مسموح");
  // مستند بلا مقهى: مسموح فقط إن كان جديداً أو أنشأه نفس المستخدم
  if (prev && !prevCafe && prev.created_by !== ctx.userId) return deny("غير مسموح");
  if (!my.length) return deny("لا يوجد اشتراك فعّال");
  return { ok: true, data: next ?? {} };
};
