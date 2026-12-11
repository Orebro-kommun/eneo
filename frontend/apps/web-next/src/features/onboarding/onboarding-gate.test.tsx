// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { QueryAppContextProvider } from "@/components/providers/app-context-from-queries";
import { browserApi } from "@/lib/api/browser";
import { loadSession } from "@/lib/api/session";
import messages from "@/lib/i18n/messages/sv.json";
import { renderInApp, testAppContext, testQueryClient } from "@/test/render";
import { useInterfaceLevel } from "./interface-level";
import { OnboardingGate } from "./onboarding-gate";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock("@/lib/api/browser", () => ({ browserApi: api }));
const startTour = vi.hoisted(() => vi.fn());
vi.mock("./onboarding-tour", () => ({ useOnboardingTour: () => startTour }));

const context = testAppContext({ settings: { onboarding_enabled: true } });
const ok = (data: unknown) => ({ data, response: new Response(null, { status: 200 }) });

function answerGetsWith(onboarding: unknown) {
  const replies = new Map<string, unknown>([
    ["/api/v1/users/me/", context.user],
    ["/api/v1/users/tenant/", context.tenant],
    ["/api/v1/settings/", context.settings],
    ["/api/v1/auth/federation-status", context.federationStatus],
    ["/api/v1/limits/", context.limits],
    ["/api/v1/whats-new/state/", null],
    ["/api/v1/onboarding/state/", onboarding]
  ]);
  api.GET.mockImplementation(async (path: string) => ok(replies.get(path)));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.POST.mockResolvedValue(ok({ required: false, level: "standard" }));
  startTour.mockResolvedValue("completed");
});

function answerWith(level: "standard" | "advanced") {
  api.POST.mockResolvedValueOnce(ok({ required: false, level }));
  fireEvent.click(screen.getByRole("button", { name: messages.onboarding_start }));
  fireEvent.click(
    screen.getByRole("radio", { name: messages.onboarding_work_preference_many_features })
  );
  fireEvent.click(screen.getByRole("button", { name: messages.next }));
  fireEvent.click(screen.getByRole("radio", { name: messages.onboarding_ai_experience_sometimes }));
  fireEvent.click(screen.getByRole("button", { name: messages.onboarding_show_result }));
}

/** Another reader of the level, as the navigation is. */
function SavedLevel() {
  return <output>{useInterfaceLevel()}</output>;
}

const savedLevel = () => document.querySelector("output")?.textContent;

async function renderGate() {
  const queryClient = testQueryClient();
  await loadSession(queryClient, browserApi);
  const onFinished = vi.fn();
  renderInApp(
    <QueryAppContextProvider
      env={{ links: context.links, frontendVersion: "1", backendVersion: "1" }}
    >
      <OnboardingGate onFinished={onFinished} />
      <SavedLevel />
    </QueryAppContextProvider>,
    { queryClient }
  );
  return { onFinished };
}

it("asks while the backend requires it, and closes into the level it saved", async () => {
  answerGetsWith({ required: true, level: null });
  const { onFinished } = await renderGate();

  const heading = await screen.findByRole("heading", { name: messages.onboarding_intro_title });
  expect(heading).toBeTruthy();
  expect(savedLevel()).toBe("advanced");

  fireEvent.click(screen.getByRole("button", { name: messages.skip }));
  fireEvent.click(screen.getByRole("button", { name: messages.onboarding_skip_confirm }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(savedLevel()).toBe("standard");
  expect(onFinished).toHaveBeenCalledTimes(1);
  // Leaving the introduction leaves its tour too.
  expect(startTour).not.toHaveBeenCalled();
});

it("shows the tour to a user whose answers gave the standard level", async () => {
  answerGetsWith({ required: true, level: null });
  const { onFinished } = await renderGate();
  await screen.findByRole("heading", { name: messages.onboarding_intro_title });

  answerWith("standard");
  fireEvent.click(await screen.findByRole("button", { name: messages.get_started }));

  await waitFor(() => expect(startTour).toHaveBeenCalledTimes(1));
  expect(savedLevel()).toBe("standard");
  // The tour places focus on its stops.
  expect(onFinished).not.toHaveBeenCalled();
});

it("gives focus to the page when the tour has nothing to show", async () => {
  startTour.mockResolvedValue("unavailable");
  answerGetsWith({ required: true, level: null });
  const { onFinished } = await renderGate();
  await screen.findByRole("heading", { name: messages.onboarding_intro_title });

  answerWith("standard");
  fireEvent.click(await screen.findByRole("button", { name: messages.get_started }));

  await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
});

it("shows no tour at the advanced level", async () => {
  answerGetsWith({ required: true, level: null });
  const { onFinished } = await renderGate();
  await screen.findByRole("heading", { name: messages.onboarding_intro_title });

  answerWith("advanced");
  fireEvent.click(await screen.findByRole("button", { name: messages.get_started }));

  await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  expect(savedLevel()).toBe("advanced");
  expect(startTour).not.toHaveBeenCalled();
});

it("shows nothing when the questions are not required", async () => {
  answerGetsWith({ required: false, level: "advanced" });
  const { onFinished } = await renderGate();

  expect(savedLevel()).toBe("advanced");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onFinished).not.toHaveBeenCalled();
});
