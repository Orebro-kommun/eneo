// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { QueryAppContextProvider } from "@/components/providers/app-context-from-queries";
import { browserApi } from "@/lib/api/browser";
import { loadSession } from "@/lib/api/session";
import messages from "@/lib/i18n/messages/sv.json";
import { expectNoAxeViolations } from "@/test/axe";
import { renderInApp, testAppContext, testQueryClient } from "@/test/render";
import { useInterfaceLevel } from "./interface-level";
import { AccountInterfaceLevel, InterfaceLevelChoice } from "./level-choice";

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));
vi.mock("@/lib/api/browser", () => ({ browserApi: api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

const context = testAppContext({ settings: { onboarding_enabled: true } });

beforeEach(() => {
  vi.clearAllMocks();
  const replies = new Map<string, unknown>([
    ["/api/v1/users/me/", context.user],
    ["/api/v1/users/tenant/", context.tenant],
    ["/api/v1/settings/", context.settings],
    ["/api/v1/auth/federation-status", context.federationStatus],
    ["/api/v1/limits/", context.limits],
    ["/api/v1/whats-new/state/", null],
    ["/api/v1/onboarding/state/", { required: false, level: "advanced" }]
  ]);
  api.GET.mockImplementation(async (path: string) => ({
    data: replies.get(path),
    response: new Response(null, { status: 200 })
  }));
  api.PUT.mockImplementation(async (_path, { body }) => ({
    data: { required: false, level: body.level },
    response: new Response(null, { status: 200 })
  }));
});

/** Another reader of the level, as the navigation is. */
function SavedLevel() {
  return <output>{useInterfaceLevel()}</output>;
}

async function renderChoice() {
  const queryClient = testQueryClient();
  await loadSession(queryClient, browserApi);
  return renderInApp(
    <QueryAppContextProvider
      env={{ links: context.links, frontendVersion: "1", backendVersion: "1" }}
    >
      <InterfaceLevelChoice />
      <SavedLevel />
    </QueryAppContextProvider>,
    { queryClient }
  );
}

it("saves a chosen level and the other readers follow without a reload", async () => {
  await renderChoice();
  expect(screen.getByRole("status").textContent).toBe("advanced");
  expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
    "standard",
    "advanced"
  ]);

  fireEvent.click(
    screen.getByRole("radio", { name: new RegExp(messages.interface_level_standard) })
  );

  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("standard"));
  expect(api.PUT).toHaveBeenCalledTimes(1);
  expect(api.PUT).toHaveBeenCalledWith("/api/v1/onboarding/level/", {
    body: { level: "standard" }
  });
  expect(toast.success).toHaveBeenCalledWith(messages.interface_level_saved);
});

it("puts the level back when saving fails", async () => {
  await renderChoice();
  api.PUT.mockResolvedValueOnce({
    error: { message: "Unavailable" },
    response: new Response(null, { status: 503 })
  });

  fireEvent.click(
    screen.getByRole("radio", { name: new RegExp(messages.interface_level_standard) })
  );

  await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(
      (
        screen.getByRole("radio", {
          name: new RegExp(messages.interface_level_advanced)
        }) as HTMLInputElement
      ).checked
    ).toBe(true)
  );
  expect(toast.success).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe("advanced");
});

it("has no axe violations", async () => {
  const { container } = await renderChoice();
  await expectNoAxeViolations(container);
});

it("says why there is no choice for an admin", () => {
  renderInApp(<AccountInterfaceLevel />, {
    appContext: testAppContext({ settings: { onboarding_enabled: true }, permissions: ["admin"] })
  });
  expect(screen.getByText(messages.interface_level_admin)).toBeTruthy();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("says why there is no choice where onboarding is off", () => {
  renderInApp(<AccountInterfaceLevel />, { appContext: testAppContext() });
  expect(screen.getByText(messages.interface_level_unavailable)).toBeTruthy();
  expect(screen.queryByRole("radio")).toBeNull();
});
