import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "crypto";
import { adminDb } from "@/lib/supabase/server";
import { WireError, wireConfirmIntent, wireCreateIntent } from "@/lib/wire";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const db = adminDb();
    let upper: string;
    let note = "";
    if (body.amount !== undefined) {
      // Хэрэглэгч өөрөө дүнгээ оруулж төлөх: SELF- угтвартай шинэ ID үүсгээд ердийн урсгалаар явна
      const amount = Number(body.amount);
      const min = Number(process.env.MIN_CUSTOM_AMOUNT || 100);
      const max = Number(process.env.MAX_CUSTOM_AMOUNT || 10000000);
      if (!Number.isInteger(amount) || amount < min || amount > max)
        return NextResponse.json({ error: `Дүн ${min.toLocaleString("en-US")}₮ - ${max.toLocaleString("en-US")}₮ хооронд байх ёстой.` }, { status: 400 });
      note = typeof body.note === "string" ? body.note.trim().slice(0, 60) : "";
      if (!note) return NextResponse.json({ error: "Гүйлгээний утгаа оруулна уу." }, { status: 400 });
      upper = `SELF-${randomBytes(5).toString("hex").toUpperCase()}`;
      let { error: insErr } = await db.from("payment_codes").insert({ code: upper, amount, status: "active", note });
      // "note" багана алга бол (schema шинэчлээгүй) утгагүйгээр үргэлжлүүлнэ — утга Wire-д хадгалагдана
      if (insErr && /note/i.test(insErr.message)) ({ error: insErr } = await db.from("payment_codes").insert({ code: upper, amount, status: "active" }));
      if (insErr) throw insErr;
    } else {
      if (typeof body.code !== "string") return NextResponse.json({ error: "ID буруу байна." }, { status: 400 });
      upper = body.code.trim().toUpperCase();
    }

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
      const created = await wireCreateIntent(Number(data.amount), data.code, `create-${attempt}`, note || undefined);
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
      await db.from("payment_codes").update({ status: data.code.startsWith("SELF-") ? "failed" : "active", wire_payment_intent_id: null }).eq("code", data.code).eq("status", "pending");
      throw err;
    }
  } catch (e: any) {
    console.error("[pay]", e);
    const msg = e instanceof WireError ? e.message : e?.message || "Төлбөр үүсгэхэд алдаа гарлаа.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
