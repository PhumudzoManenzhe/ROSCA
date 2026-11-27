import { NextResponse } from "next/server";

import { cachedBrief, type ContextBrief, type ContextItem } from "@/lib/context";

/**
 * Country context, researched live by Firecrawl.
 *
 * Why this is in the product and not a bolted-on page: a savings circle's terms
 * only make sense against the local cost of money. Inflation decides what a late
 * fee should be; the remittance corridor decides whether settling in a stablecoin
 * is worth it at all. The agent uses this to propose terms instead of guessing.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type FirecrawlSearchResponse = {
  data?: unknown;
  web?: unknown;
};

function pickItems(payload: FirecrawlSearchResponse): ContextItem[] {
  const candidates = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.web) ? payload.web : [];

  return candidates
    .map((entry): ContextItem | null => {
      const record = entry as Record<string, unknown>;
      const title = typeof record.title === "string" ? record.title : null;
      const detail =
        (typeof record.description === "string" && record.description) ||
        (typeof record.snippet === "string" && record.snippet) ||
        null;
      const url = typeof record.url === "string" ? record.url : undefined;
      if (!title || !detail) return null;
      return { title: title.slice(0, 140), detail: detail.slice(0, 320), url };
    })
    .filter((item): item is ContextItem => item !== null)
    .slice(0, 4);
}

export async function POST(request: Request) {
  let country = "South Africa";
  try {
    const body = (await request.json()) as { country?: string };
    if (typeof body.country === "string" && body.country.trim()) country = body.country.trim().slice(0, 60);
  } catch {
    // Fall through with the default country.
  }

  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) {
    return NextResponse.json(cachedBrief(country) satisfies ContextBrief);
  }

  const query = `informal rotating savings groups ${country} remittance costs inflation household savings`;

  try {
    const response = await fetch("https://api.firecrawl.dev/v1/search", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ query, limit: 5, timeout: 20_000 }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!response.ok) {
      return NextResponse.json({
        ...cachedBrief(country),
        note: `Firecrawl returned ${response.status}. Showing the cached brief.`,
      } satisfies ContextBrief);
    }

    const payload = (await response.json()) as FirecrawlSearchResponse;
    const items = pickItems(payload);

    if (items.length === 0) {
      return NextResponse.json({
        ...cachedBrief(country),
        note: "Firecrawl returned no usable results. Showing the cached brief.",
      } satisfies ContextBrief);
    }

    return NextResponse.json({ country, source: "firecrawl", items } satisfies ContextBrief);
  } catch {
    return NextResponse.json({
      ...cachedBrief(country),
      note: "Firecrawl is unreachable right now. Showing the cached brief.",
    } satisfies ContextBrief);
  }
}
