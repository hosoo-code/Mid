import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { adminDb } from "@/lib/supabase/server";
import { WireError, wireConfirmIntent, wireCreateIntent } from "@/lib/wire";

export async function POST(req: Request) {
  try {
    const { code } = await req.json();
    if (typeof code !== "string") return NextResponse.json({ error: "ID буруу байна." }, { status: 400 });
    const db = adminDb();

    // Хаагдсан/орхигдсон төлбөрийн оролдлого (10+ минут) → ID-г дахин ашиглах боломжтой болгоно
    const stale = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    await db.from("payment_codes").update({ status: "active" }).eq("code", code.trim().toUpperCase()).eq("status", "pending").lt("updated_at", stale);

    const { data, error } = await db
      .from("payment_codes")
      .select("id,code,amount,status,expires_at")
      .eq("code", code.trim().toUpperCase())
      .maybeSingle();
    if (error) throw error;
    if (!data || data.status !== "active" || (data.expires_at && new Date(data.expires_at) < new Date()))
      return NextResponse.json({ error: "Энэ ID ашиглах боломжгүй байна." }, { status: 404 });

    const { data: locked, error: lockError } = await db.rpc("start_payment_for_code", { p_code: data.code });
    if (lockError) throw lockError;
    if (!locked?.length) return NextResponse.json({ error: "ID одоо төлбөр хүлээн авах боломжгүй байна." }, { status: 409 });

    try {
      const attempt = randomUUID();
      const created = await wireCreateIntent(Number(data.amount), data.code, `create-${attempt}`);
      // Webhook түрүүлж ирсэн ч intent id олдохын тулд confirm-оос ӨМНӨ хадгална
      const { error: updateError } = await db
        .from("payment_codes")
        .update({ wire_payment_intent_id: created.id })
        .eq("code", data.code)
        .eq("status", "pending");
      if (updateError) throw updateError;
      const pi = await wireConfirmIntent(created.id, `confirm-${attempt}`);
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
