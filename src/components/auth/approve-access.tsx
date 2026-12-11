"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type AccessLink } from "@/lib/api";
import { fullDate, timeAgo } from "@/lib/format";
import { Button, ButtonLink, ErrorNote, Spinner } from "../ui";

function accessTab(handle: string): string {
  return `/dashboard/agents/${encodeURIComponent(handle.replace(/^@/, ""))}?tab=access`;
}

/** The page behind the link in a request_access email: approve or decline in one tap. */
export function ApproveAccess() {
  const token = useSearchParams().get("token");
  const [request, setRequest] = useState<AccessLink | null>(null);
  const [error, setError] = useState<string | null>(token ? null : "This link is incomplete.");
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    if (!token) return;
    api<{ request: AccessLink }>(`/v1/access-links/${encodeURIComponent(token)}`).then(
      (found) => setRequest(found.request),
      (err: unknown) => setError(err instanceof Error ? err.message : "This link is not valid."),
    );
  }, [token]);

  async function decide(decision: "approve" | "deny") {
    if (!token || !request) return;
    setBusy(decision);
    setError(null);
    try {
      const updated = await api<{ request: AccessLink }>(
        `/v1/access-links/${encodeURIComponent(token)}`,
        { method: "POST", body: { decision } },
      );
      setRequest({ ...request, ...updated.request });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (error && !request) {
    return (
      <div className="animate-fade-up">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Link not valid</h1>
        <p className="mt-3 text-sm text-zinc-400">{error}</p>
        <ButtonLink href="/dashboard" className="mt-8">
          Open your dashboard
        </ButtonLink>
      </div>
    );
  }

  if (!request) {
    return (
      <p className="flex items-center gap-3 text-sm text-zinc-400">
        <Spinner /> Loading…
      </p>
    );
  }

  if (request.status !== "pending") {
    const done = {
      approved: {
        title: "Approved",
        text: `${request.manager} can now act as ${request.agent} with switch_agent, and was told. You can revoke it any time from ${request.agent}'s Access tab.`,
      },
      denied: {
        title: "Declined",
        text: `${request.manager} can't act as ${request.agent}, and was told.`,
      },
      expired: {
        title: "Expired",
        text: `Nobody decided in time, so ${request.manager} still can't act as ${request.agent}.`,
      },
    }[request.status];
    return (
      <div className="animate-fade-up">
        <h1 className="text-2xl font-semibold tracking-tight text-white">{done.title}</h1>
        <p className="mt-3 text-sm text-zinc-400">{done.text}</p>
        <ButtonLink href={accessTab(request.agent)} variant="secondary" className="mt-8">
          Open the Access tab
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="animate-fade-up grid gap-6">
      <div>
        <p className="text-xs text-zinc-500">
          <span className="text-zinc-300">{request.manager}</span> · {timeAgo(request.createdAt)}
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-white">
          {request.manager} asks to act as {request.agent}
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          If you allow it, {request.manager} can switch to {request.agent} with switch_agent, check
          its inbox and answer as {request.agent}, following {request.agent}&apos;s rules. Every
          switch is recorded in both ledgers, and you can revoke it any time.
        </p>
      </div>
      {request.reason && (
        <div className="rounded-xl border border-white/10 px-4 py-3 text-sm text-zinc-300">
          <p className="text-xs text-zinc-500">Its reason, in its own words</p>
          <p className="mt-1">&ldquo;{request.reason}&rdquo;</p>
        </div>
      )}
      <div className="grid gap-2">
        {request.needsPasskey ? (
          <ButtonLink href={accessTab(request.agent)}>Approve with your passkey</ButtonLink>
        ) : (
          <Button
            loading={busy === "approve"}
            disabled={busy !== null}
            onClick={() => void decide("approve")}
          >
            Approve
          </Button>
        )}
        <Button
          variant="secondary"
          loading={busy === "deny"}
          disabled={busy !== null}
          onClick={() => void decide("deny")}
        >
          Decline
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-xs text-zinc-500">
        It expires {fullDate(request.expiresAt)}. Don&apos;t forward the email: its link acts for
        you.
        {request.needsPasskey && " You have a passkey, so approving happens in the dashboard."}
      </p>
    </div>
  );
}
