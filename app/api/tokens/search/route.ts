import { NextResponse } from "next/server";
import { searchTokens } from "@/lib/bch";
import { errMsg } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const query = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 64) {
    return NextResponse.json({ error: "Enter a token name or symbol." }, { status: 400 });
  }
  if (/^[0-9a-f]{64}$/i.test(query)) {
    return NextResponse.json({ error: "Token IDs do not use suggestions." }, { status: 400 });
  }

  try {
    const { hits, error } = await searchTokens(query);
    return NextResponse.json({ hits: hits.slice(0, 8), error });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 502 });
  }
}
