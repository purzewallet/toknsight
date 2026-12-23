import { NextResponse } from "next/server";
import { getAddressTxs, parseAddress } from "@/lib/bch";
import { errMsg } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const addr = parseAddress(decodeURIComponent(address));
  if (!addr) return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  const u = new URL(req.url);
  const cursor = Math.max(0, Number(u.searchParams.get("cursor") ?? 0) || 0);
  const limit = Math.min(25, Math.max(1, Number(u.searchParams.get("limit") ?? 5) || 5));
  try {
    return NextResponse.json(await getAddressTxs(addr, cursor, limit));
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 502 });
  }
}
