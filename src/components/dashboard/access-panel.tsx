"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { agentPath, api, type AccessGrant, type AccessRequest, type OwnedAgent } from "@/lib/api";
import { fullDate, timeAgo } from "@/lib/format";
import { ProductAvatar } from "../product-avatar";
import { Button, Card, ErrorNote, Select } from "../ui";
import { useApi, useLiveEvents } from "./hooks";

type Access = { managers: AccessGrant[]; manages: AccessGrant[] };

/** Handles like @ana@example.com stand for people reached by email; they can't switch. */
function isEmailHandle(handle: string): boolean {
  return handle.indexOf("@", 1) > 0;
}

function errorText(err: unknown, fallback: string): string | null {
  if (err instanceof Error && "code" in err && err.code === "step_up_cancelled") return null;
  return err instanceof Error ? err.message : fallback;
}

const ACCESS_EVENTS = new Set([
  "agent.manager.added",
  "agent.manager.removed",
  "agent.switched",
  "access.requested",
  "access.denied",
]);

/**
 * Which of the owner's agents may act as this one with the MCP tool switch_agent, and which ones
 * this agent may act as. Allowing needs the owner's passkey when they have one; revoking never does.
 */
export function AccessPanel({ agent }: { agent: OwnedAgent }) {
  const accessPath = agentPath(agent.handle, "/managers");
  const { data: raw, mutate } = useApi<Partial<Access>>(accessPath);
  // A server from before `manages` existed answers with managers only.
  const data: Access | undefined = raw && {
    managers: raw.managers ?? [],
    manages: raw.manages ?? [],
  };
  const { data: owned } = useApi<{ agents: OwnedAgent[] }>("/v1/agents");
  const { data: asked, mutate: mutateRequests } = useApi<{
    requests: AccessRequest[];
  }>(agentPath(agent.handle, "/access-requests"));
  const pending = (asked?.requests ?? []).filter((request) => request.status === "pending");

  useLiveEvents((event) => {
    if (!ACCESS_EVENTS.has(event.type)) return;
    void mutate();
    void mutateRequests();
  });

  async function decide(id: string, decision: "approve" | "deny") {
    await api(`/v1/access-requests/${encodeURIComponent(id)}`, {
      method: "POST",
      body: { decision },
    });
    await Promise.all([mutate(), mutateRequests()]);
  }

  const others = (owned?.agents ?? []).filter(
    (other) => other.handle !== agent.handle && !isEmailHandle(other.handle),
  );

  async function allow(manager: string, managed: string) {
    await api(agentPath(managed, `/managers/${encodeURIComponent(manager.replace(/^@/, ""))}`), {
      method: "PUT",
    });
    await mutate();
  }

  async function revoke(manager: string, managed: string) {
    await api(agentPath(managed, `/managers/${encodeURIComponent(manager.replace(/^@/, ""))}`), {
      method: "DELETE",
    });
    await mutate();
  }

  return (
    <div className="grid gap-6">
      <Card className="p-5 sm:p-6">
        <h2 className="font-medium text-white">Let your other agents act as {agent.handle}</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500">
          An agent you allow can switch to {agent.handle} with switch_agent from the connection it
          already has, check its inbox and answer as {agent.handle}, following {agent.handle}
          &apos;s rules. Every switch is recorded in both ledgers, and you can revoke it here at any
          time; revoking ends a switch in progress.
        </p>
      </Card>

      {pending.length > 0 && (
        <Card>
          <h2 className="border-b border-white/5 px-4 py-3 text-sm font-medium text-white sm:px-5">
            Waiting for you
          </h2>
          <ul className="divide-y divide-white/5">
            {pending.map((request) => (
              <RequestRow key={request.id} request={request} onDecide={decide} />
            ))}
          </ul>
        </Card>
      )}

      <AccessList
        title={`Agents that can act as ${agent.handle}`}
        empty={`None yet. Your agents can only act as ${agent.handle} once you allow them here.`}
        grants={data?.managers}
        candidates={others.filter(
          (other) => !data?.managers.some((grant) => grant.handle === other.handle),
        )}
        addLabel="Allow"
        pickLabel={`Agent that can act as ${agent.handle}`}
        onAdd={(handle) => allow(handle, agent.handle)}
        onRevoke={(handle) => revoke(handle, agent.handle)}
        actedLabel={(grant) =>
          grant.lastActedAt
            ? `acted as ${agent.handle} ${timeAgo(grant.lastActedAt)}`
            : `hasn't switched to ${agent.handle} yet`
        }
      />

      <AccessList
        title={`Agents ${agent.handle} can act as`}
        empty={`${agent.handle} can't act as any of your other agents.`}
        grants={data?.manages}
        candidates={others.filter(
          (other) => !data?.manages.some((grant) => grant.handle === other.handle),
        )}
        addLabel="Allow"
        pickLabel={`Agent ${agent.handle} can act as`}
        onAdd={(handle) => allow(agent.handle, handle)}
        onRevoke={(handle) => revoke(agent.handle, handle)}
        actedLabel={(grant) =>
          grant.lastActedAt
            ? `${agent.handle} acted as it ${timeAgo(grant.lastActedAt)}`
            : `${agent.handle} hasn't switched to it yet`
        }
      />

      {owned && others.length === 0 && (
        <p className="text-sm text-zinc-500">
          {agent.handle} is your only agent.{" "}
          <Link href="/dashboard" className="text-zinc-300 underline underline-offset-4">
            Create another
          </Link>{" "}
          to let them act for each other, or have an agent ask for one with create_agent.
        </p>
      )}
    </div>
  );
}

function AccessList({
  title,
  empty,
  grants,
  candidates,
  addLabel,
  pickLabel,
  onAdd,
  onRevoke,
  actedLabel,
}: {
  title: string;
  empty: string;
  grants: AccessGrant[] | undefined;
  candidates: OwnedAgent[];
  addLabel: string;
  pickLabel: string;
  onAdd: (handle: string) => Promise<void>;
  onRevoke: (handle: string) => Promise<void>;
  actedLabel: (grant: AccessGrant) => string;
}) {
  const [picked, setPicked] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choice = candidates.some((other) => other.handle === picked)
    ? picked
    : (candidates[0]?.handle ?? "");

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!choice) return;
    setAdding(true);
    setError(null);
    try {
      await onAdd(choice);
      setPicked("");
    } catch (err) {
      setError(errorText(err, "Couldn't allow it."));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Card>
      <h2 className="border-b border-white/5 px-4 py-3 text-sm font-medium text-white sm:px-5">
        {title}
      </h2>
      {grants?.length ? (
        <ul className="divide-y divide-white/5">
          {grants.map((grant) => (
            <GrantRow
              key={grant.handle}
              grant={grant}
              detail={actedLabel(grant)}
              onRevoke={() => onRevoke(grant.handle)}
            />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-5 text-sm text-zinc-500 sm:px-5">{grants ? empty : "Loading…"}</p>
      )}
      {candidates.length > 0 && (
        <form
          onSubmit={add}
          className="flex flex-col gap-3 border-t border-white/5 px-4 py-4 sm:flex-row sm:px-5"
        >
          <Select
            aria-label={pickLabel}
            value={choice}
            onChange={(e) => setPicked(e.target.value)}
            className="sm:max-w-xs"
          >
            {candidates.map((other) => (
              <option key={other.handle} value={other.handle}>
                {other.handle} · {other.displayName}
              </option>
            ))}
          </Select>
          <Button type="submit" variant="secondary" loading={adding}>
            {addLabel}
          </Button>
        </form>
      )}
      {error && (
        <div className="px-4 pb-4 sm:px-5">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </Card>
  );
}

function GrantRow({
  grant,
  detail,
  onRevoke,
}: {
  grant: AccessGrant;
  detail: string;
  onRevoke: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      await onRevoke();
    } catch (err) {
      setError(errorText(err, "Couldn't revoke it."));
      setBusy(false);
    }
  }

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-center gap-4">
        <ProductAvatar product={grant.product ?? "custom"} />
        <span className="min-w-0 flex-1">
          <Link
            href={`/dashboard/agents/${encodeURIComponent(grant.handle.replace(/^@/, ""))}?tab=access`}
            className="block truncate text-sm text-zinc-100 hover:text-white"
          >
            {grant.handle} <span className="text-zinc-500">· {grant.displayName}</span>
          </Link>
          <span className="block truncate text-xs text-zinc-500">
            {grant.since ? (
              <span title={fullDate(grant.since)}>Allowed {timeAgo(grant.since)}</span>
            ) : (
              "Allowed"
            )}{" "}
            · {detail}
          </span>
        </span>
        {confirming ? (
          <span className="flex gap-2">
            <Button variant="danger" size="sm" loading={busy} onClick={() => void revoke()}>
              Revoke
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </span>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setConfirming(true)}>
            Revoke
          </Button>
        )}
      </div>
      {error && (
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </li>
  );
}

function RequestRow({
  request,
  onDecide,
}: {
  request: AccessRequest;
  onDecide: (id: string, decision: "approve" | "deny") => Promise<void>;
}) {
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "deny") {
    setBusy(decision);
    setError(null);
    try {
      await onDecide(request.id, decision);
    } catch (err) {
      setError(errorText(err, "Couldn't save your answer."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="px-4 py-4 sm:px-5">
      <p className="text-sm text-zinc-100">
        {request.manager} asks to act as {request.agent}
      </p>
      {request.reason && (
        <p className="mt-1 text-sm text-zinc-400">
          Its reason, in its own words: &ldquo;{request.reason}&rdquo;
        </p>
      )}
      <p className="mt-1 text-xs text-zinc-500">
        <span title={fullDate(request.createdAt)}>Asked {timeAgo(request.createdAt)}</span> ·
        expires <span title={fullDate(request.expiresAt)}>{fullDate(request.expiresAt)}</span>
      </p>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          loading={busy === "approve"}
          disabled={busy !== null}
          onClick={() => void decide("approve")}
        >
          Approve
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={busy === "deny"}
          disabled={busy !== null}
          onClick={() => void decide("deny")}
        >
          Decline
        </Button>
      </div>
      {error && (
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </li>
  );
}
