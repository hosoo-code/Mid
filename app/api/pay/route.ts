import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { adminDb } from "@/lib/supabase/server";
import { WireError, wireConfirmIntent, wireCreateIntent } from "@/lib/wire";

export async function POST(req: Request) {
  try {
    const { code } = await req.json();
    if (typeof code !== "string") return NextResponse.json({ error: "ID буруу байна." }, { status: 400 });
    const db = adminDb();

    const upper = code.trim().toUpperCase();
    // Нэг rpc-ээр шалгаад түгжинэ (өмнөх select + rpc-г нэгтгэсэн)
    let { data: locked, error: lockError } = await db.rpc("start_payment_for_code", { p_code: upper });
    if (lockError) throw lockError;
    if (!locked?.length) {
      // Хаагдсан/орхигдсон оролдлого (11+ минут) байвал чөлөөлж дахин оролдоно
      const stale = new Date(Date.now() - 11 * 60 * 1000).toISOString();
      const { data: freed } = await db.from("payment_codes").update({ status: "active" }).eq("code", upper).eq("status", "pending").lt("updated_at", stale).select("id");
      if (freed?.length) ({ data: locked, error: lockError } = await db.rpc("start_payment_for_code", { p_code: upper }));
      if (lockError) throw lockError;
    }
    if (!locked?.length) return NextResponse.json({ error: "Энэ ID ашиглах боломжгүй эсвэл төлбөр хүлээгдэж байна." }, { status: 409 });
    const data = locked[0] as { code: string; amount: number };

    try {
      const attempt = randomUUID();
      const created = await wireCreateIntent(Number(data.amount), data.code, `create-${attempt}`);
      // DB-д хадгалах ба Wire confirm-ийг зэрэг хийнэ (хэрэглэгч төлөхөөс өмнө webhook ирэхгүй тул аюулгүй)
      const [saved, pi] = await Promise.all([
        db.from("payment_codes").update({ wire_payment_intent_id: created.id }).eq("code", data.code).eq("status", "pending"),
        wireConfirmIntent(created.id, `confirm-${attempt}`),
      ]);
      if (saved.error) throw saved.error;
      return NextResponse.json({
        intentId: pi.id,
        amount: data.amount,
        nextAction: pi.next_action ?? created.next_action ?? null,
      });
    } catch (err) {
      await db.from("payment_codes").update({ status: "active", wire_payment_intent_id: null }).eq("code", data.code).eq("status", "pending");
      throw err;
    }
  } catch (e: any) {
    console.error("[pay]", e);
    const msg = e instanceof WireError ? e.message : e?.message || "Төлбөр үүсгэхэд алдаа гарлаа.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
