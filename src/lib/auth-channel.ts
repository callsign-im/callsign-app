// Lets a window waiting for the sign-in email hear that its link was opened in another tab of the
// same browser. The session cookie is shared, so the waiting window can carry on by itself, which
// matters when it's the window an app opened to connect Callsign.

const CHANNEL = "callsign:auth";
const ACK_TIMEOUT_MS = 800;

type AuthMessage = { type: "signed-in"; id: string } | { type: "continuing"; id: string };

function open(): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
}

/**
 * Tells other windows the link signed this browser in. Resolves true when a window that was
 * connecting an app answered that it's carrying on, so this tab can step aside.
 */
export function announceSignIn(): Promise<boolean> {
  const channel = open();
  if (!channel) return Promise.resolve(false);
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const done = (tookOver: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(tookOver);
    };
    const timer = setTimeout(() => done(false), ACK_TIMEOUT_MS);
    channel.onmessage = ({ data }: MessageEvent<AuthMessage>) => {
      if (data?.type === "continuing" && data.id === id) done(true);
    };
    channel.postMessage({ type: "signed-in", id } satisfies AuthMessage);
  });
}

/**
 * Calls `onSignedIn` when another tab signs this browser in. With `takeOver`, it also answers that
 * this window carries on, so the other tab stops instead of continuing too.
 */
export function listenForSignIn(onSignedIn: () => void, takeOver: boolean): () => void {
  const channel = open();
  if (!channel) return () => {};
  channel.onmessage = ({ data }: MessageEvent<AuthMessage>) => {
    if (data?.type !== "signed-in") return;
    if (takeOver) channel.postMessage({ type: "continuing", id: data.id } satisfies AuthMessage);
    onSignedIn();
  };
  return () => channel.close();
}
