// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { renderInApp } from "@/test/render";

const api = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock("@/lib/api/browser", () => ({ browserApi: api }));

import {
  AssistantOperationalMessagesBanner,
  OperationalMessagesBanner
} from "./operational-messages-banner";
import { ACTIVE_MESSAGES_REFRESH_MS } from "./operational-messages";

const ok = (data: unknown) => Promise.resolve({ data, response: new Response("{}") });

const banner = (id: string, severity: "info" | "warning", message: string) => ({
  id,
  message,
  severity,
  starts_at: "2026-11-18T08:00:00Z",
  ends_at: null
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("OperationalMessagesBanner", () => {
  it("shows every active message: a warning as an alert, info as a status, in the given order", async () => {
    api.GET.mockImplementation(() =>
      ok({
        items: [
          banner("m-1", "warning", "Eneo startas om kl. 18."),
          banner("m-2", "info", "Ny version i morgon.\nLäs nyheterna.")
        ],
        count: 2
      })
    );
    const before = document.activeElement;
    const { container } = renderInApp(<OperationalMessagesBanner />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Varning");
    expect(alert.textContent).toContain("Eneo startas om kl. 18.");
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Info");
    expect(status.textContent).toContain("Ny version i morgon.");
    expect(alert.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No way to dismiss them, and focus stays where it was.
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(api.GET).toHaveBeenCalledWith("/api/v1/operational-messages/active/");
    await expectNoAxeViolations(container);
  });

  it("shows the administrator's text as text, never as markup", async () => {
    api.GET.mockImplementation(() =>
      ok({ items: [banner("m-1", "info", "<b>Fet</b> <img src=x onerror=alert(1)>")], count: 1 })
    );
    const { container } = renderInApp(<OperationalMessagesBanner />);

    expect((await screen.findByRole("status")).textContent).toContain(
      "<b>Fet</b> <img src=x onerror=alert(1)>"
    );
    expect(container.querySelector("b, img")).toBeNull();
  });

  it("shows nothing without active messages", async () => {
    api.GET.mockImplementation(() => ok({ items: [], count: 0 }));
    const { container } = renderInApp(<OperationalMessagesBanner />);

    await waitFor(() => expect(api.GET).toHaveBeenCalled());
    expect(container.querySelector("[data-operational-messages]")).toBeNull();
  });

  it("shows nothing, and throws nothing, when the messages cannot be read", async () => {
    api.GET.mockImplementation(() =>
      Promise.resolve({ error: { message: "Down" }, response: new Response("{}", { status: 503 }) })
    );
    const { container } = renderInApp(
      <div>
        <OperationalMessagesBanner />
        <p>Sidan</p>
      </div>
    );

    await waitFor(() => expect(api.GET).toHaveBeenCalled());
    // Let the failure settle before judging what shows.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByText("Sidan")).toBeTruthy();
    expect(container.querySelector("[data-operational-messages]")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("refresh while the page stays open", () => {
  const scheduled = banner("m-9", "warning", "Planerat underhåll till 12:30.");
  const shown = () =>
    screen.queryByText("Planerat underhåll till 12:30.", { exact: false }) !== null;

  /** Before the start, during, after the end. */
  function serverAnswers() {
    api.GET.mockImplementationOnce(() => ok({ items: [], count: 0 }))
      .mockImplementationOnce(() => ok({ items: [scheduled], count: 1 }))
      .mockImplementation(() => ok({ items: [], count: 0 }));
  }

  afterEach(() => vi.useRealTimers());

  it.each([
    ["the shell", () => <OperationalMessagesBanner />, undefined],
    [
      "the assistant chat",
      () => <AssistantOperationalMessagesBanner assistantId="a-1" />,
      { params: { query: { assistant_id: "a-1" } } }
    ]
  ])(
    "%s shows a scheduled message at its start and drops it at its end without a reload",
    async (_, Banner, options) => {
      // Only the refresh cycle runs on fake time.
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      serverAnswers();
      renderInApp(<Banner />);
      await waitFor(() => expect(api.GET).toHaveBeenCalledTimes(1));
      expect(shown()).toBe(false);

      await act(async () => vi.advanceTimersByTime(ACTIVE_MESSAGES_REFRESH_MS));
      await waitFor(() => expect(shown()).toBe(true));

      await act(async () => vi.advanceTimersByTime(ACTIVE_MESSAGES_REFRESH_MS));
      await waitFor(() => expect(shown()).toBe(false));

      expect(api.GET).toHaveBeenCalledTimes(3);
      for (const call of api.GET.mock.calls) {
        expect(call).toEqual(
          options
            ? ["/api/v1/operational-messages/active/", options]
            : ["/api/v1/operational-messages/active/"]
        );
      }
    }
  );
});
