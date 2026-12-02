import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/server";
import { wireGetIntent } from "@/lib/wire";

export const dynamic = "force-dynamic";

// Клиент төлбөрийн төлөвийг polling хийнэ. Wire-аас дахин асууж (body-д итгэхгүй) баталгаажуулна.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = adminDb();
  const { data: row } = await db
    .from("payment_codes")
    .select("code,amount,status")
    .eq("wire_payment_intent_id", id)
    .maybeSingle();
  if (!row) return NextResponse.json({ status: "pending" });
  if (row.status === "used" || row.status === "paid") return NextResponse.json({ status: "succeeded" });

  try {
    const pi = await wireGetIntent(id);
    if (pi.status === "succeeded") {
      if (Number(pi.amount) !== Number(row.amount)) {
        console.error("[pay/status] amount mismatch", id, pi.amount, row.amount);
        return NextResponse.json({ status: "failed" });
      }
      const { error } = await db.rpc("complete_payment_by_wire_intent", { p_intent_id: id, p_event_id: `poll-${id}` });
      if (error) throw error;
      return NextResponse.json({ status: "succeeded" });
    }
    if (pi.status === "canceled" || pi.status === "failed") {
      const reset = row.code.startsWith("SELF-") ? { status: "failed" } : { status: "active", wire_payment_intent_id: null };
      await db.from("payment_codes").update(reset).eq("wire_payment_intent_id", id).eq("status", "pending");
      return NextResponse.json({ status: "failed" });
    }
  } catch (e) {
    console.error("[pay/status]", e);
  }
  return NextResponse.json({ status: "pending" });
}
