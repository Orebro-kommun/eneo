import { useCallback } from "react";
import { useTranslations } from "use-intl";
import type { TourOutcome, TourStop } from "@/features/whats-new/tour";
import { useOptionalTour } from "@/features/whats-new/tour-provider";

/** Every stop is on the personal assistant's chat, where a new user starts. */
const TOUR_PAGE = "/spaces/personal/chat";

/**
 * The stops in the order the bubbles show them, by their `data-tour` anchors.
 * A stop whose anchor is not on screen (Historik on a phone, whose header has
 * no tabs) is left out and the count follows.
 */
const STOPS = [
  { anchor: "onboarding-composer", body: "onboarding_tour_composer" },
  { anchor: "onboarding-new-conversation", body: "onboarding_tour_new_conversation" },
  { anchor: "onboarding-history", body: "onboarding_tour_history" },
  { anchor: "onboarding-profile-menu", body: "onboarding_tour_profile_menu" }
] as const;

/**
 * Starts the onboarding tour: speech bubbles over the chat's main parts, on
 * Nyheter's tour engine (one tour at a time, Escape ends it). Null where the
 * app's tour provider is missing (tests, previews).
 */
export function useOnboardingTour(): (() => Promise<TourOutcome>) | null {
  const t = useTranslations();
  const tour = useOptionalTour();
  const startStops = tour?.startStops;

  const start = useCallback(() => {
    if (!startStops) return Promise.resolve<TourOutcome>("unavailable");
    const stops: TourStop[] = STOPS.map(({ anchor, body }) => ({
      href: TOUR_PAGE,
      anchor,
      body: t(body)
    }));
    return startStops(stops, {
      next: t("next"),
      previous: t("back"),
      done: t("onboarding_tour_done"),
      progress: t("onboarding_tour_progress", { current: "{current}", total: "{total}" })
    });
  }, [startStops, t]);

  return startStops ? start : null;
}
