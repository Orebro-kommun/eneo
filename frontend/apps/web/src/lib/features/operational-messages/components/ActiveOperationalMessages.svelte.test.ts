import { render } from "vitest-browser-svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ACTIVE_MESSAGES_REFRESH_MS } from "../activeOperationalMessages";
import type { OperationalMessageBanner } from "../operationalMessageForm";

const fetch = vi.hoisted(() => vi.fn());
vi.mock("$lib/core/Eneo", () => ({ getEneo: () => ({ client: { fetch } }) }));

import AssistantOperationalMessages from "./AssistantOperationalMessages.svelte";
import OrganisationOperationalMessages from "./OrganisationOperationalMessages.svelte";

const scheduled: OperationalMessageBanner = {
  id: "message-1",
  message: "Planned maintenance until 12:30",
  severity: "warning",
  starts_at: "2026-12-13T08:00:00Z",
  ends_at: "2026-12-13T12:30:00Z"
};

/** What the server answers on each request: before the start, during, after the end. */
function serverAnswers(...answers: OperationalMessageBanner[][]) {
  for (const items of answers) fetch.mockResolvedValueOnce({ items, count: items.length });
  fetch.mockResolvedValue({ items: [], count: 0 });
}

const banner = (container: HTMLElement) =>
  container.querySelector('[data-testid="operational-messages"]');

/** Lets the timers and the fetch promise that follows them run. */
async function wait(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  fetch.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("assistant operational messages", () => {
  test("a scheduled message shows at its start and goes at its end without navigation", async () => {
    serverAnswers([], [scheduled], []);
    const { container } = render(AssistantOperationalMessages, { assistantId: "assistant-1" });

    await wait(0);
    expect(banner(container)).toBeNull();

    await wait(ACTIVE_MESSAGES_REFRESH_MS);
    expect(banner(container)).toHaveTextContent(scheduled.message);

    await wait(ACTIVE_MESSAGES_REFRESH_MS);
    expect(banner(container)).toBeNull();

    expect(fetch).toHaveBeenCalledTimes(3);
    for (const [, options] of fetch.mock.calls) {
      expect(options.params).toEqual({ query: { assistant_id: "assistant-1" } });
    }
  });

  test("a failed refresh keeps the messages that show", async () => {
    fetch.mockResolvedValueOnce({ items: [scheduled], count: 1 });
    fetch.mockRejectedValueOnce(new Error("offline"));
    const { container } = render(AssistantOperationalMessages, { assistantId: "assistant-1" });

    await wait(0);
    await wait(ACTIVE_MESSAGES_REFRESH_MS);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(banner(container)).toHaveTextContent(scheduled.message);
  });

  test("stops asking when the chat closes", async () => {
    serverAnswers([]);
    const { unmount } = render(AssistantOperationalMessages, { assistantId: "assistant-1" });
    await wait(0);

    unmount();
    await wait(ACTIVE_MESSAGES_REFRESH_MS * 3);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("a hidden tab does not ask, and asks at once when it comes back", async () => {
    serverAnswers([]);
    let hidden = true;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    render(AssistantOperationalMessages, { assistantId: "assistant-1" });
    await wait(0);

    await wait(ACTIVE_MESSAGES_REFRESH_MS * 2);
    expect(fetch).toHaveBeenCalledTimes(1);

    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await wait(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("organisation operational messages in the shell", () => {
  test("a scheduled message shows at its start and goes at its end without navigation", async () => {
    serverAnswers([scheduled], []);
    const { container } = render(OrganisationOperationalMessages, { initial: [] });

    await wait(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(banner(container)).toBeNull();

    await wait(ACTIVE_MESSAGES_REFRESH_MS);
    expect(banner(container)).toHaveTextContent(scheduled.message);

    await wait(ACTIVE_MESSAGES_REFRESH_MS);
    expect(banner(container)).toBeNull();

    for (const [path, options] of fetch.mock.calls) {
      expect(path).toBe("/api/v1/operational-messages/active/");
      expect(options.params).toEqual({});
    }
  });

  test("shows the layout's messages first, and keeps them when a refresh fails", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));
    const { container } = render(OrganisationOperationalMessages, { initial: [scheduled] });
    expect(banner(container)).toHaveTextContent(scheduled.message);

    await wait(ACTIVE_MESSAGES_REFRESH_MS);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(banner(container)).toHaveTextContent(scheduled.message);
  });

  test("stops asking when the shell is torn down", async () => {
    const { unmount } = render(OrganisationOperationalMessages, { initial: [] });
    unmount();
    await wait(ACTIVE_MESSAGES_REFRESH_MS * 3);
    expect(fetch).not.toHaveBeenCalled();
  });
});
