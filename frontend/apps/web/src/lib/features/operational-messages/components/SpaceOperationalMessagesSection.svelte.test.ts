import { render } from "vitest-browser-svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { m } from "$lib/paraglide/messages";

import { ACTIVE_MESSAGES_REFRESH_MS } from "../activeOperationalMessages";
import type { OperationalMessageAdmin } from "../operationalMessageForm";

const fetch = vi.hoisted(() => vi.fn());
vi.mock("$lib/core/Eneo", () => ({ getEneo: () => ({ client: { fetch } }) }));

import SpaceOperationalMessagesSection from "./SpaceOperationalMessagesSection.svelte";

const at = (status: OperationalMessageAdmin["status"]): OperationalMessageAdmin => ({
  id: "message-1",
  message: "The assistant is down 08:00-12:30",
  severity: "warning",
  starts_at: "2026-12-13T08:00:00Z",
  ends_at: "2026-12-13T12:30:00Z",
  status,
  scope_type: "space",
  scope_id: "space-1",
  scope_name: "Bygglov",
  space_id: "space-1",
  show_in_public: false,
  created_by: "admin@example.com",
  created_at: "2026-12-12T08:00:00Z",
  updated_at: "2026-12-12T08:00:00Z"
});

beforeEach(() => {
  vi.useFakeTimers();
  fetch.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a message's status follows its start and end without navigation", async () => {
  // The server works the status out on each read: before the start, during, after the end.
  for (const status of ["scheduled", "active", "ended"] as const) {
    fetch.mockResolvedValueOnce({ items: [at(status)], count: 1 });
  }
  const { container } = render(SpaceOperationalMessagesSection, {
    spaceId: "space-1",
    assistants: []
  });

  await vi.advanceTimersByTimeAsync(0);
  expect(container).toHaveTextContent(m.operational_messages_status_scheduled());

  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS);
  expect(container).toHaveTextContent(m.operational_messages_status_active());

  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS);
  expect(container).toHaveTextContent(m.operational_messages_status_ended());
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("stops asking when the section goes", async () => {
  fetch.mockResolvedValue({ items: [], count: 0 });
  const { unmount } = render(SpaceOperationalMessagesSection, {
    spaceId: "space-1",
    assistants: []
  });
  await vi.advanceTimersByTimeAsync(0);
  unmount();
  await vi.advanceTimersByTimeAsync(ACTIVE_MESSAGES_REFRESH_MS * 3);
  expect(fetch).toHaveBeenCalledTimes(1);
});
