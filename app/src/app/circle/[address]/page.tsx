import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Chrome } from "@/components/Chrome";
import { Console } from "@/components/Console";
import { shortAddress } from "@/lib/format";
import { loadSnapshot } from "@/lib/read";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ address: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { address } = await params;
  return { title: `Circle ${shortAddress(address, 5)} · Imali` };
}

export default async function CirclePage({ params }: Params) {
  const { address } = await params;
  const snapshot = await loadSnapshot(address).catch(() => null);

  if (!snapshot) notFound();

  return (
    <Chrome>
      <Console snapshot={snapshot} />
    </Chrome>
  );
}
