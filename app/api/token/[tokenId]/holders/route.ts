import { NextResponse } from "next/server";
import { getTokenHolders } from "@/lib/bch";
import { errMsg } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ tokenId: string }> }) {
  const { tokenId } = await params;
  if (!/^[0-9a-f]{64}$/i.test(tokenId)) return NextResponse.json({ error: "Invalid tokenId" }, { status: 400 });
  try {
    return NextResponse.json(await getTokenHolders(tokenId));
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 502 });
  }
}
