"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { api } from "@/lib/api";
import { announceSignIn } from "@/lib/auth-channel";
import { takePendingHandle } from "@/lib/pending-handle";
import { takeReturnPath } from "@/lib/return-path";
import { ButtonLink, Spinner } from "../ui";

export function VerifyLogin() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [handedOff, setHandedOff] = useState(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ created: boolean }>("/v1/auth/verify", { method: "POST", body: { token } }).then(
      async ({ created }) => {
        track(created ? "sign_up" : "login", { method: "email" });
        // A window that was connecting an app carries on by itself; don't open a second copy here.
        if (await announceSignIn()) {
          takeReturnPath();
          takePendingHandle();
          setHandedOff(true);
          return;
        }
        const back = takeReturnPath();
        const claim = takePendingHandle();
        router.replace(
          back ?? (claim ? `/dashboard?claim=${encodeURIComponent(claim)}` : "/dashboard"),
        );
      },
      (err: unknown) => setError(err instanceof Error ? err.message : "Sign-in failed."),
    );
  }, [token, router]);

  if (!token || error) {
    return (
      <div className="animate-fade-up">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Link not valid</h1>
        <p className="mt-3 text-sm text-zinc-400">
          {error ?? "This sign-in link is incomplete."} Request a new one to continue.
        </p>
        <ButtonLink href="/login" className="mt-8">
          Back to sign in
        </ButtonLink>
      </div>
    );
  }

  if (handedOff) {
    return (
      <div className="animate-fade-up">
        <h1 className="text-2xl font-semibold tracking-tight text-white">You&apos;re signed in</h1>
        <p className="mt-3 text-sm text-zinc-400">
          Go back to the window where you were connecting your app to approve it. You can close this
          tab.
        </p>
      </div>
    );
  }

  return (
    <p className="flex items-center gap-3 text-sm text-zinc-400">
      <Spinner /> Signing you in…
    </p>
  );
}
