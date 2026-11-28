import type { Metadata } from "next";

import { Chrome } from "@/components/Chrome";
import { CreateCircle } from "@/components/CreateCircle";

export const metadata: Metadata = { title: "Start a circle · Imali" };

export default function NewCirclePage() {
  return (
    <Chrome>
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        <div>
          <p className="eyebrow">New circle</p>
          <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight sm:text-4xl">
            Start a savings circle
          </h1>
          <p className="mt-3 text-[0.92rem] leading-relaxed text-muted">
            One signature creates the circle and its vault. The vault has no key: the program signs every outflow, and
            the only recipient it can pay is the member whose turn it is.
          </p>
        </div>

        <CreateCircle />

        <p className="font-mono text-[0.62rem] leading-relaxed text-muted">
          Members join from their own wallets on the circle page, so nobody ever holds another person&apos;s money. The
          circle stays in <span className="text-sand">forming</span> until every seat is taken and the rotation is
          committed.
        </p>
      </div>
    </Chrome>
  );
}
