import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/server";
export async function POST(req:Request){
 try{
  const {code}=await req.json(); if(typeof code!=="string"||code.trim().length<5) return NextResponse.json({error:"ID кодоо зөв оруулна уу."},{status:400});
  const db=adminDb(); const {data,error}=await db.from("payment_codes").select("code,amount,status,expires_at").eq("code",code.trim().toUpperCase()).maybeSingle();
  if(error) throw error;
  if(!data||data.status!=="active"||(data.expires_at&&new Date(data.expires_at)<new Date())) return NextResponse.json({error:"ID хүчингүй, ашиглагдсан эсвэл хугацаа дууссан байна."},{status:404});
  return NextResponse.json({code:data.code,amount:data.amount});
 }catch(e){console.error(e);return NextResponse.json({error:"Серверийн алдаа."},{status:500});}
}
