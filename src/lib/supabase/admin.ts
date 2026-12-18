import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/** عميل بصلاحية كاملة. للخادم فقط، ولا يُستخدم إلا بعد التحقق من صلاحية المستخدم */
export const adminClient = () =>
  createClient(env.supabaseUrl(), env.serviceRole(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
