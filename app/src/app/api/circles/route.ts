import { NextResponse } from "next/server";

import { loadMyCircles } from "@/lib/read";

/**
 * The circles one wallet belongs to.
 *
 * A GET because it reads nothing of the caller's and holds no secret: the answer is
 * derived from public `Member` accounts. The program's state is the source of truth,
 * so this route is a thin filter over it, not a profile store.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = new URL(request.url).searchParams.get("owner") ?? "";
  if (!owner) {
    return NextResponse.json({ error: "owner is required." }, { status: 400 });
  }

  const circles = await loadMyCircles(owner).catch(() => []);
  return NextResponse.json({ circles });
}
