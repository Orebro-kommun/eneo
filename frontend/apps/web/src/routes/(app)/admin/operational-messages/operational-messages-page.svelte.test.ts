import { render } from "vitest-browser-svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { m } from "$lib/paraglide/messages";

import { ACTIVE_MESSAGES_REFRESH_MS } from "$lib/features/operational-messages/activeOperationalMessages";
import type { OperationalMessageAdmin } from "$lib/features/operational-messages/operationalMessageForm";

const invalidate = vi.hoisted(() => vi.fn(async (_dependency: string) => {}));

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  disableScrollHandling: vi.fn(),
  goto: vi.fn(),
  invalidate,
  invalidateAll: vi.fn(),
  onNavigate: vi.fn(),
  preloadCode: vi.fn(),
  preloadData: vi.fn(),
  pushState: vi.fn(),
  refreshAll: vi.fn(),
  replaceState: vi.fn()
}));

import OperationalMessagesPage from "./+page.svelte";

const at = (status: OperationalMessageAdmin["status"]): OperationalMessageAdmin => ({
  id: "message-1",
  message: "We upgrade Eneo 08:00-12:30",
  severity: "warning",
  starts_at: "2026-12-13T08:00:00Z",
  ends_at: "2026-12-13T12:30:00Z",
  status,
  scope_type: "organisation",
  scope_id: null,
  scope_name: null,
  space_id: null,
  show_in_public: false,
  created_by: "admin@example.com",
  created_at: "2026-12-12T08:00:00Z",
  updated_at: "2026-12-12T08:00:00Z"
});

const data = (status: OperationalMessageAdmin["status"]) =>
  ({ messages: [at(status)], models: [], providers: [], eneo: {} }) as never;

const organisationTab = (count: number) =>
  m.operational_messages_tab_count({
    label: m.operational_messages_tab_organisation(),
    count
  });

beforeEach(() => {
  vi.useFakeTimers();
  invalidate.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

test("the status and the active count follow a message's start and end without navigation", async () => {
  const view = render(OperationalMessagesPage, { data: data("scheduled") });
  // SvelteKit reruns the load on invalidate: answer with the status the server reads now.
  const answers = ["active", "ended"] as const;
  invalidate.mockImplementation(async (dependency) => {
    if (dependency === "admin:operational-messages") {
      view.rerender({ data: data(answers[invalidate.mock.calls.length - 1]) });
    }
  });

  await vi.advanceTimersByTimeAsync(0);
  expect(view.container).toHaveTextContent(m.operational_messages_status_scheduled());
  expect(view.container).toHaveTextContent(organisationTab(0));

  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS);
  expect(invalidate).toHaveBeenCalledWith("admin:operational-messages");
  expect(view.container).toHaveTextContent(m.operational_messages_status_active());
  expect(view.container).toHaveTextContent(organisationTab(1));

  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS);
  expect(view.container).toHaveTextContent(m.operational_messages_status_ended());
  expect(view.container).toHaveTextContent(organisationTab(0));

  view.unmount();
  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS * 3);
  expect(invalidate).toHaveBeenCalledTimes(2);
});
