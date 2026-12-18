import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** عميل Supabase بجلسة المستخدم الحالي (من الكوكيز) */
export const createClient = async () => {
  const cookieStore = await cookies();
  return createServerClient(env.supabaseUrl(), env.supabaseAnon(), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // يُستدعى من Server Component: تحديث الجلسة يتم في proxy.ts
        }
      },
    },
  });
};
