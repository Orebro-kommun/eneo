import type { WidgetClient, WidgetPublicConfig } from "@eneo/eneo-js";
import { useEffect, useState } from "react";
import { ACTIVE_MESSAGES_REFRESH_MS } from "@/features/operational-messages/operational-messages";

type Messages = NonNullable<WidgetPublicConfig["operational_messages"]>;

/**
 * The operational messages a widget shows. They start from the configuration
 * the widget opened with, and the public configuration is read again on the
 * app banners' cadence, so a scheduled message shows at its start and goes at
 * its end without a reload. A hidden tab waits and reads at once when it
 * comes back; a failed read keeps what already shows.
 */
export function useWidgetOperationalMessages(
  client: WidgetClient,
  initial: WidgetPublicConfig["operational_messages"]
): Messages {
  const [messages, setMessages] = useState<Messages>(() => initial ?? []);

  useEffect(() => {
    let current = true;
    const refresh = () => {
      if (document.hidden) return;
      client
        .config()
        .then((loaded) => {
          if (current) setMessages(loaded.operational_messages ?? []);
        })
        .catch(() => {});
    };
    const timer = setInterval(refresh, ACTIVE_MESSAGES_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [client]);

  return messages;
}
