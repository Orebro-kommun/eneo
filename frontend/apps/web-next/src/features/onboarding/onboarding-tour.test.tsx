// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import messages from "@/lib/i18n/messages/sv.json";
import { renderHookInApp } from "@/test/render";
import { useOnboardingTour } from "./onboarding-tour";

const tour = vi.hoisted(() => ({
  current: null as null | { startStops: ReturnType<typeof vi.fn> }
}));
vi.mock("@/features/whats-new/tour-provider", () => ({ useOptionalTour: () => tour.current }));

it("shows the chat's main parts in order, with the bubbles' texts and buttons", async () => {
  tour.current = { startStops: vi.fn().mockResolvedValue("completed") };
  const { result } = renderHookInApp(() => useOnboardingTour());

  expect(await result.current?.()).toBe("completed");
  const [stops, labels] = tour.current.startStops.mock.calls[0] ?? [];
  expect(stops).toEqual([
    {
      href: "/spaces/personal/chat",
      anchor: "onboarding-composer",
      body: messages.onboarding_tour_composer
    },
    {
      href: "/spaces/personal/chat",
      anchor: "onboarding-new-conversation",
      body: messages.onboarding_tour_new_conversation
    },
    {
      href: "/spaces/personal/chat",
      anchor: "onboarding-history",
      body: messages.onboarding_tour_history
    },
    {
      href: "/spaces/personal/chat",
      anchor: "onboarding-profile-menu",
      body: messages.onboarding_tour_profile_menu
    }
  ]);
  expect(labels).toEqual({
    next: messages.next,
    previous: messages.back,
    done: messages.onboarding_tour_done,
    progress: "{current} av {total}"
  });
});

it("is unavailable without the app's tour provider", () => {
  tour.current = null;
  const { result } = renderHookInApp(() => useOnboardingTour());
  expect(result.current).toBeNull();
});
