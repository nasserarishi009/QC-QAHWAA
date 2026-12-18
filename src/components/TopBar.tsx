import Link from "next/link";
import { getCtx } from "@/lib/access";

export const TopBar = async () => {
  const ctx = await getCtx().catch(() => null);
  return (
    <header className="top">
      <div className="in">
        <Link href="/" className="brand">
          ☕ جودة المقهى
        </Link>
        <nav>
          {ctx ? (
            <>
              <Link href="/app">فتح التطبيق</Link>
              <Link href="/billing">الاشتراك</Link>
              {ctx.isOwner && <Link href="/admin">لوحة الإدارة</Link>}
              <Link href="/account">حسابي</Link>
            </>
          ) : (
            <>
              <Link href="/#pricing">الأسعار</Link>
              <Link href="/login">تسجيل الدخول</Link>
              <Link href="/signup">حساب جديد</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
