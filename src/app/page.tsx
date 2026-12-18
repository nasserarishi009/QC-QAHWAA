import Link from "next/link";
import { TopBar } from "@/components/TopBar";
import { listPlans, sar } from "@/lib/billing";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

const FEATURES = [
  ["وصفات ومعايرة يومية", "وصفة لكل بن يضعها المدرب، والباريستا يسجّل المعايرة بصورة الميزان ويعرف فوراً هل هو ضمن الوصفة."],
  ["قوائم الجودة اليومية", "بنود الجودة بصور إثبات واسم الموظف والوقت، والإجراءات التصحيحية حتى الإغلاق."],
  ["تعليم واختبارات", "دروس القهوة المختصة بمستويين، اختبار بعد كل درس، ومراجعة شهرية وشهادات."],
  ["التكلفة والهدر", "تكلفة الكوب وهامش الربح، سجل الهدر بالريال، وتقرير شهري لصاحب المقهى PDF و Excel."],
  ["المخزون والصيانة", "عمر البن والمخزون وقائمة إعادة الطلب، جدول الصيانة ودليل الأعطال وجودة الماء."],
  ["الفريق والشفتات", "جدول الشفتات وجواز المهارات ونقاط الفريق، وطلب التدريب من المدرب مباشرة."],
];

export default async function Home() {
  const plans = await listPlans().catch(() => []);
  return (
    <>
      <TopBar />
      <main className="wrap">
        <section className="hero">
          <h1>منصة الجودة والتدريب للمقاهي المختصة</h1>
          <p>كل ما يحتاجه فريق البار ومدير التشغيل في مكان واحد: الوصفات، المعايرة، الجودة اليومية، التدريب، والتقارير.</p>
          <div className="row">
            <Link className="btn" href="/signup">
              ابدأ تجربة مجانية {env.trialDays()} يوماً
            </Link>
            <Link className="btn ghost" href="/login" style={{ color: "#f7f3ee" }}>
              لدي حساب
            </Link>
          </div>
        </section>
        <section className="grid">
          {FEATURES.map(([t, d]) => (
            <div className="card" key={t}>
              <h3>{t}</h3>
              <p className="mute" style={{ margin: 0 }}>
                {d}
              </p>
            </div>
          ))}
        </section>
        <h2 id="pricing" style={{ marginTop: 24 }}>
          الأسعار
        </h2>
        <section className="grid">
          {plans.map((p) => (
            <div className="card" key={p.id}>
              <h3>{p.name}</h3>
              <div className="price">{sar(p.price_halalas)} ريال</div>
              <p className="mute">{p.description}</p>
              <Link className="btn" href="/billing">
                اشترك الآن
              </Link>
            </div>
          ))}
          {!plans.length && <p className="mute">الأسعار تظهر هنا بعد ربط قاعدة البيانات.</p>}
        </section>
        <p className="mute" style={{ marginTop: 24 }}>
          الاشتراك لكل مقهى. الدفع آمن عبر ميسر (مدى، فيزا، ماستركارد، Apple Pay).
        </p>
      </main>
    </>
  );
}
