import { NextResponse } from "next/server";
import { z } from "zod";

const requestSchema = z.object({ accessToken: z.string().min(1).max(4096) });

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({success:false,error:"Invalid JSON body."},{status:400}); }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({success:false,error:"A valid Pi access token is required."},{status:400});

  try {
    const piResponse = await fetch("https://api.minepi.com/v2/me", {
      method:"GET",
      headers:{Authorization:`Bearer ${parsed.data.accessToken}`},
      cache:"no-store",
    });
    if (!piResponse.ok) return NextResponse.json({success:false,error:"Pi could not verify this session."},{status:401});

    const pioneer = z.object({uid:z.string().min(1),username:z.string().min(1)}).safeParse(await piResponse.json());
    if (!pioneer.success) return NextResponse.json({success:false,error:"Pi returned an invalid identity response."},{status:502});

    return NextResponse.json({success:true,user:{uid:pioneer.data.uid,username:pioneer.data.username}});
  } catch {
    return NextResponse.json({success:false,error:"Pi identity service is temporarily unavailable."},{status:502});
  }
}