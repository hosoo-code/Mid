import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/server";
import { createWireCheckout } from "@/lib/wire";
export async function POST(req:Request){
 try{
  const {code}=await req.json(); if(typeof code!=="string") return NextResponse.json({error:"ID буруу байна."},{status:400});
  const db=adminDb(); const {data,error}=await db.from("payment_codes").select("id,code,amount,status,expires_at").eq("code",code.trim().toUpperCase()).maybeSingle();
  if(error) throw error;
  if(!data||data.status!=="active"||(data.expires_at&&new Date(data.expires_at)<new Date())) return NextResponse.json({error:"Энэ ID ашиглах боломжгүй байна."},{status:404});
  const {data:locked,error:lockError}=await db.rpc("start_payment_for_code",{p_code:data.code});
  if(lockError) throw lockError;
  if(!locked?.length) return NextResponse.json({error:"ID одоо төлбөр хүлээн авах боломжгүй байна."},{status:409});
  let checkout;try{checkout=await createWireCheckout(data.amount,data.code)}catch(err){await db.from("payment_codes").update({status:"active"}).eq("code",data.code).eq("status","pending");throw err}
  const {error:updateError}=await db.from("payment_codes").update({wire_payment_intent_id:checkout.intentId}).eq("code",data.code).eq("status","pending");
  if(updateError) throw updateError;
  return NextResponse.json({url:checkout.checkoutUrl});
 }catch(e:any){console.error(e);return NextResponse.json({error:e.message||"Төлбөр үүсгэхэд алдаа гарлаа."},{status:500});}
}
