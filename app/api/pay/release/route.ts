import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/server";
import { wireGetIntent } from "@/lib/wire";

// Хэрэглэгч төлбөрийн цонхыг хаахад төлөгдөөгүй бол ID-г дахин ашиглахаар чөлөөлнө.
// (Дараа нь төлсөн ч webhook 'active' төлөвтэй кодыг мөн дуусгана.)
export async function POST(req: Request) {
  try {
    const { intentId } = await req.json();
    if (typeof intentId !== "string") return NextResponse.json({ ok: false }, { status: 400 });
    const pi = await wireGetIntent(intentId);
    if (pi.status !== "succeeded") {
      await adminDb().from("payment_codes").update({ status: "active" }).eq("wire_payment_intent_id", intentId).eq("status", "pending").not("code", "like", "SELF-%");
    }
    return NextResponse.json({ ok: true, status: pi.status });
  } catch (e) {
    console.error("[pay/release]", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
