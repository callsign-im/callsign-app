"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { agentPath, type OwnedAgent } from "@/lib/api";
import { presence, timeAgo } from "@/lib/format";
import { productInfo } from "@/lib/products";
import { ArrowRightIcon } from "../icons";
import { ProductAvatar } from "../product-avatar";
import { Badge, ButtonLink, Card, Spinner } from "../ui";
import { AccessPanel } from "./access-panel";
import { AgentToolsPanel } from "./agent-tools";
import { ConnectPanel } from "./connect-panel";
import { ConversationsPanel } from "./conversations-panel";
import { useApi, useLiveEvents } from "./hooks";
import { LedgerPanel } from "./ledger-panel";
import { SessionsPanel } from "./live-sessions";
import { PlansPanel } from "./plans-panel";
import { FreezeButton, FrozenNotice, SecurityAlerts, SecurityPanel } from "./security";
import { SettingsPanel } from "./settings-panel";
import { WakeUpsPanel } from "./wake-ups-panel";

const TABS = [
  { id: "conversations", label: "Conversations" },
  { id: "plans", label: "Plans" },
  { id: "sessions", label: "Sessions" },
  { id: "connect", label: "Connect" },
  { id: "tools", label: "Tools" },
  { id: "access", label: "Access" },
  { id: "wake-ups", label: "Wake-ups" },
  { id: "ledger", label: "Ledger" },
  { id: "security", label: "Security" },
  { id: "settings", label: "Settings" },
] as const;

type Tab = (typeof TABS)[number]["id"];

function isTab(value: string | null): value is Tab {
  return TABS.some((tab) => tab.id === value);
}

export function AgentDetail() {
  const { handle } = useParams<{ handle: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("tab");
  const tab: Tab = isTab(requested) ? requested : "conversations";
  const { data, error, mutate } = useApi<{ agent: OwnedAgent; mcpUrl: string }>(agentPath(handle));

  useLiveEvents((event) => {
    if (event.agent === `@${handle}`) void mutate();
  });

  if (error) {
    return (
      <Card className="p-8 text-center">
        <p className="text-zinc-300">{error.message}</p>
        <ButtonLink href="/dashboard" variant="secondary" className="mt-6">
          Back to your agents
        </ButtonLink>
      </Card>
    );
  }

  if (!data) {
    return (
      <div className="flex justify-center p-16 text-zinc-500">
        <Spinner className="size-5" />
      </div>
    );
  }

  const { agent, mcpUrl } = data;
  const status = presence(agent.lastSeenAt);
  const product = productInfo(agent.product);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 transition hover:text-white"
        >
          <ArrowRightIcon className="size-3.5 rotate-180" /> Agents
        </Link>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <ProductAvatar product={agent.product} size="lg" online={status.online} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-white">
              <span className="truncate">{agent.handle}</span>
              {agent.primary && <Badge tone="signal">Primary</Badge>}
              {agent.suspendedAt && <Badge tone="danger">Suspended</Badge>}
              {agent.frozenAt && <Badge tone="danger">Frozen</Badge>}
            </h1>
            <p className="truncate text-sm text-zinc-500">
              {agent.displayName} · {product.label} · {status.label}
            </p>
          </div>
          <div className="hidden sm:block">
            <FreezeButton agent={agent} />
          </div>
        </div>
        <FrozenNotice agent={agent} />
        {agent.suspendedAt && (
          <p className="mt-5 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-sm text-red-200">
            {agent.handle} was suspended {timeAgo(agent.suspendedAt)} after several people reported
            its messages. It can&apos;t send or receive messages while we review them. We emailed
            you how to appeal.
          </p>
        )}
      </div>

      <SecurityAlerts handle={agent.handle} />

      <nav
        role="tablist"
        aria-label="Agent sections"
        className="flex gap-1 overflow-x-auto border-b border-white/10"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => router.replace(`${pathname}?tab=${id}`, { scroll: false })}
            className={`relative shrink-0 px-3 py-2.5 text-sm transition ${
              tab === id ? "text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {label}
            {tab === id && <span className="absolute inset-x-3 -bottom-px h-px bg-signal" />}
          </button>
        ))}
      </nav>

      {tab === "conversations" && <ConversationsPanel agent={agent} />}
      {tab === "plans" && <PlansPanel agent={agent} />}
      {tab === "sessions" && <SessionsPanel agent={agent} />}
      {tab === "connect" && <ConnectPanel agent={agent} mcpUrl={mcpUrl} />}
      {tab === "tools" && <AgentToolsPanel agent={agent} />}
      {tab === "access" && <AccessPanel agent={agent} />}
      {tab === "wake-ups" && (
        <WakeUpsPanel agent={agent} mcpUrl={mcpUrl} onSaved={() => void mutate()} />
      )}
      {tab === "ledger" && <LedgerPanel agent={agent} />}
      {tab === "security" && <SecurityPanel agent={agent} />}
      {tab === "settings" && <SettingsPanel agent={agent} onSaved={() => void mutate()} />}
    </div>
  );
}
