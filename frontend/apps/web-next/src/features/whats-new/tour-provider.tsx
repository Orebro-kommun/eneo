import { UNRELEASED, type Locale, type ReleaseEntry } from "@eneo/whats-new";
import { useLocale, useTranslations } from "use-intl";
import { usePathname, useRouter } from "@/lib/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { runStops, runTour, type StopLabels, type TourOutcome, type TourStop } from "./tour";

interface TourContextValue {
  running: boolean;
  /** Nyheter's "Visa mig": a release's entries, badged with its version. */
  start: (entries: ReleaseEntry[], version: string) => Promise<TourOutcome>;
  /** Any other tour (onboarding's), with its own stops and button texts. */
  startStops: (stops: readonly TourStop[], labels: StopLabels) => Promise<TourOutcome>;
  stop: () => void;
}

type Navigate = (href: string) => void;

const TourContext = createContext<TourContextValue | null>(null);

export function TourProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale() as Locale;
  const t = useTranslations();
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const expectedPath = useRef<string | null>(null);

  const stop = useCallback(() => controller.current?.abort(), []);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (!controller.current) return;
    if (expectedPath.current === pathname) {
      expectedPath.current = null;
      return;
    }
    if (expectedPath.current === null) stop();
  }, [pathname, stop]);

  // One tour at a time: a new one stops the last; Escape and leaving the
  // tour's own pages end it.
  const drive = useCallback(
    async (
      run: (navigate: Navigate, signal: AbortSignal) => Promise<TourOutcome>
    ): Promise<TourOutcome> => {
      stop();
      const session = new AbortController();
      controller.current = session;
      setRunning(true);
      const escape = (event: KeyboardEvent) => {
        if (event.key === "Escape") session.abort();
      };
      window.addEventListener("keydown", escape);
      try {
        return await run((href) => {
          expectedPath.current = new URL(href, window.location.href).pathname;
          router.push(href);
        }, session.signal);
      } finally {
        window.removeEventListener("keydown", escape);
        if (controller.current === session) {
          controller.current = null;
          expectedPath.current = null;
          setRunning(false);
        }
      }
    },
    [router, stop]
  );

  const start = useCallback(
    (entries: ReleaseEntry[], version: string) =>
      drive((navigate, signal) =>
        runTour(
          entries,
          locale,
          {
            done: t("whats_new_spotlight_done"),
            next: t("whats_new_tour_next"),
            previous: t("whats_new_tour_previous"),
            progress: t("whats_new_tour_progress", { current: "{current}", total: "{total}" }),
            version:
              version === UNRELEASED
                ? t("whats_new_upcoming")
                : t("whats_new_tour_version", { version })
          },
          navigate,
          signal
        )
      ),
    [drive, locale, t]
  );

  const startStops = useCallback(
    (stops: readonly TourStop[], labels: StopLabels) =>
      drive((navigate, signal) => runStops(stops, labels, navigate, signal)),
    [drive]
  );

  return (
    <TourContext.Provider value={{ running, start, startStops, stop }}>
      {children}
    </TourContext.Provider>
  );
}

export function useTour(): TourContextValue {
  const context = useContext(TourContext);
  if (!context) throw new Error("useTour must be used inside the app layout");
  return context;
}

/** For UI that is also rendered without the app layout (tests, previews): null there. */
export function useOptionalTour(): TourContextValue | null {
  return useContext(TourContext);
}
