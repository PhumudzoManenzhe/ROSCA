import { NextResponse } from "next/server";

import { DEMO_CIRCLE, PROGRAM_ID, RPC_URL } from "@/lib/config";
import { getConnection, loadCircle } from "@/lib/read";
import { keypairFromEnv } from "@/lib/server/program";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What this deployment is actually wired to.
 *
 * Written for the minute after a deploy, when the only questions that matter are
 * whether the environment arrived and whether the cluster answers. Both are
 * answered here, in one request, instead of by pressing buttons and guessing
 * which of the three things that could be wrong is wrong.
 *
 * Nothing returned here is a secret. A public key is already on chain; the half
 * that signs is never read, only loaded, and its absence is reported as a
 * boolean. If this route is reachable, so is everything it names.
 */
export async function GET() {
  const agent = keypairFromEnv("AGENT_KEYPAIR");
  const faucet = keypairFromEnv("FAUCET_KEYPAIR");

  let cluster: { reachable: boolean; slot?: number; error?: string };
  try {
    const connection = getConnection();
    cluster = { reachable: true, slot: await connection.getSlot("confirmed") };
  } catch (error) {
    cluster = { reachable: false, error: error instanceof Error ? error.message.split("\n")[0] : String(error) };
  }

  let circle: { readable: boolean; status?: string; round?: number; members?: number; error?: string };
  if (!DEMO_CIRCLE) {
    circle = { readable: false, error: "no NEXT_PUBLIC_DEMO_CIRCLE in this build" };
  } else {
    try {
      const snapshot = await loadCircle(DEMO_CIRCLE);
      circle = snapshot
        ? {
            readable: true,
            status: snapshot.status,
            round: snapshot.currentRound,
            members: snapshot.members.length,
          }
        : { readable: false, error: "the account is not on this cluster" };
    } catch (error) {
      circle = { readable: false, error: error instanceof Error ? error.message.split("\n")[0] : String(error) };
    }
  }

  const healthy = cluster.reachable && circle.readable && Boolean(agent);

  return NextResponse.json(
    {
      healthy,
      program: PROGRAM_ID,
      rpc: RPC_URL,
      cluster,
      demoCircle: DEMO_CIRCLE || null,
      circle,
      // A missing agent key is not fatal - the circle console still reads, and a
      // human can crank payouts - but it does mean the agent panel has nothing to
      // sign with, so it is the one field worth checking after a deploy.
      agent: agent ? agent.publicKey.toBase58() : null,
      faucet: faucet ? faucet.publicKey.toBase58() : null,
      notes: [
        healthy ? "cluster, circle and agent are all in place" : "see the fields above for what is missing",
        "NEXT_PUBLIC_* is inlined at build time, so changing one needs a redeploy",
        "a secret key is never returned; only the public half is",
      ],
    },
    { status: healthy ? 200 : 503 }
  );
}
