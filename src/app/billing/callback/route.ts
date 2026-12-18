import { NextResponse, type NextRequest } from "next/server";
import { confirmPayment } from "@/lib/billing";

export const dynamic = "force-dynamic";

/** ميسر يرجع المستخدم هنا بعد الدفع ومعه ?id= */
export const GET = async (req: NextRequest) => {
  const id = req.nextUrl.searchParams.get("id") || "";
  const result = await confirmPayment(id);
  return NextResponse.redirect(new URL(`/billing?result=${result}`, req.url));
};
