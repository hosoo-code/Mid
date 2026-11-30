import {NextResponse} from "next/server";import {adminDb} from "@/lib/supabase/server";import {createClient} from "@supabase/supabase-js";
async function isAdmin(req:Request){const auth=req.headers.get("authorization");if(!auth?.startsWith("Bearer "))return false;const supa=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);const {data:{user}}=await supa.auth.getUser(auth.slice(7));if(!user)return false;const db=adminDb();const {data}=await db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();return !!data}
export async function GET(req:Request){if(!await isAdmin(req))return NextResponse.json({error:"Unauthorized"},{status:401});const {data,error}=await adminDb().from("payment_codes").select("id,code,amount,status,created_at").order("created_at",{ascending:false}).limit(200);if(error)return NextResponse.json({error:error.message},{status:500});return NextResponse.json({items:data})}
export async function POST(req:Request){if(!await isAdmin(req))return NextResponse.json({error:"Unauthorized"},{status:401});try{const {amount,count}=await req.json();if(!Number.isInteger(amount)||amount<1||amount>1000000000||!Number.isInteger(count)||count<1||count>100)return NextResponse.json({error:"Дүн болон тоо ширхэг буруу байна."},{status:400});const db=adminDb();const {data,error}=await db.rpc("create_payment_codes",{p_amount:amount,p_count:count});if(error)throw error;return NextResponse.json({items:data})}catch(e:any){return NextResponse.json({error:e.message||"Үүсгэхэд алдаа гарлаа."},{status:500})}}

export async function DELETE(req:Request){
  if(!await isAdmin(req))return NextResponse.json({error:"Unauthorized"},{status:401});
  try{
    const {id}=await req.json();
    if(typeof id!=="string")return NextResponse.json({error:"ID буруу байна."},{status:400});
    const {error}=await adminDb().from("payment_codes").delete().eq("id",id);
    if(error)throw error;
    return NextResponse.json({ok:true});
  }catch(e:any){return NextResponse.json({error:e.message||"Устгахад алдаа гарлаа."},{status:500})}
}
