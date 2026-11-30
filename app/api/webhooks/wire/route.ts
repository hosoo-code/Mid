import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/server";
import { verifyWireSignature } from "@/lib/webhook";
export async function POST(req:Request){
 const raw=await req.text();
 if(!verifyWireSignature(raw,req.headers.get("WirePayment-Signature"))) return new NextResponse("Invalid signature",{status:400});
 try{
  const event=JSON.parse(raw);
  if(event.type==="payment_intent.succeeded"){
   const intent=event.data?.object;
   if(!intent?.id) return new NextResponse("Missing intent",{status:400});
   const db=adminDb();
   const {error}=await db.rpc("complete_payment_by_wire_intent",{p_intent_id:intent.id,p_event_id:event.id});
   if(error) throw error;
  }
  return NextResponse.json({received:true});
 }catch(e){console.error(e);return new NextResponse("Webhook processing failed",{status:500});}
}
