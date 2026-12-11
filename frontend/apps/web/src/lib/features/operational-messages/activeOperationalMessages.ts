import type { Eneo } from "@eneo/eneo-js";
import type { OperationalMessageBanner } from "./operationalMessageForm";

/**
 * How often a banner asks again, so a message that starts or ends shows or
 * goes without a reload. The same cadence as the React app.
 */
export const ACTIVE_MESSAGES_REFRESH_MS = 2 * 60_000;

/**
 * The messages that show now: the organisation's, or with `assistantId` only
 * those for that assistant, its space and its model.
 */
export async function fetchActiveOperationalMessages(
  eneo: Eneo,
  assistantId?: string
): Promise<OperationalMessageBanner[]> {
  const response = await eneo.client.fetch("/api/v1/operational-messages/active/", {
    method: "get",
    params: assistantId ? { query: { assistant_id: assistantId } } : {}
  });
  return response.items ?? [];
}

/**
 * Calls `refresh` every {@link ACTIVE_MESSAGES_REFRESH_MS} while the tab is
 * visible, and at once when a hidden tab comes back. Returns the teardown.
 */
export function refreshActiveOperationalMessages(refresh: () => void): () => void {
  const refreshIfVisible = () => {
    if (!document.hidden) refresh();
  };
  const timer = setInterval(refreshIfVisible, ACTIVE_MESSAGES_REFRESH_MS);
  document.addEventListener("visibilitychange", refreshIfVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", refreshIfVisible);
  };
}
