"use server";
import { revalidatePath } from "next/cache";
import { getCtx } from "@/lib/access";
import { adminClient } from "@/lib/supabase/admin";
import { extendCafe } from "@/lib/billing";

/** كل إجراء في لوحة الإدارة يتحقق من جديد أن المستخدم هو المدرب */
const mustOwner = async () => {
  const ctx = await getCtx();
  if (!ctx?.isOwner) throw new Error("غير مسموح");
  return ctx;
};

export const extendCafeAction = async (form: FormData) => {
  await mustOwner();
  const cafe = String(form.get("cafe") || "");
  const days = Number(form.get("days") || 0);
  if (!cafe || !days) return;
  await extendCafe(cafe, { days, note: "تمديد يدوي من الإدارة" });
  revalidatePath("/admin");
};

export const setCafeEndAction = async (form: FormData) => {
  await mustOwner();
  const cafe = String(form.get("cafe") || "");
  const end = String(form.get("end") || "");
  if (!cafe || !end) return;
  await adminClient()
    .from("cafe_subscriptions")
    .upsert(
      { cafe_id: cafe, current_period_end: new Date(end + "T23:59:59").toISOString(), note: "تاريخ يدوي من الإدارة", updated_at: new Date().toISOString() },
      { onConflict: "cafe_id" },
    );
  revalidatePath("/admin");
};

export const savePlanAction = async (form: FormData) => {
  await mustOwner();
  const id = String(form.get("id") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  const price = Math.round(Number(form.get("price") || 0) * 100);
  const months = Number(form.get("months") || 0);
  if (!id || price < 100 || months < 1) return;
  await adminClient()
    .from("plans")
    .upsert(
      {
        id,
        name: String(form.get("name") || id),
        description: String(form.get("description") || ""),
        price_halalas: price,
        months,
        active: form.get("active") === "on",
        sort: Number(form.get("sort") || 0),
      },
      { onConflict: "id" },
    );
  revalidatePath("/admin");
  revalidatePath("/");
};

export const toggleAdminAction = async (form: FormData) => {
  const ctx = await mustOwner();
  const id = String(form.get("id") || "");
  if (!id || id === ctx.userId) return;
  await adminClient().from("profiles").update({ is_admin: form.get("value") === "1" }).eq("id", id);
  revalidatePath("/admin");
};
