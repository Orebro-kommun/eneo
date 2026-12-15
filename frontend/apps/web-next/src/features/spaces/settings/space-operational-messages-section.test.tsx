// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import { ACTIVE_MESSAGES_REFRESH_MS } from "@/features/operational-messages/operational-messages";
import { renderInApp } from "@/test/render";
import type { Space } from "../space";
import { makeSpace } from "../testing/space-fixture";

const state = vi.hoisted(() => ({ space: null as unknown as Space }));
const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/navigation", () => import("@/test/navigation"));
vi.mock("@/features/spaces/use-space", async () => {
  const { useSpaceFromQuery } = await import("@/features/spaces/testing/space-query");
  return { useSpace: () => useSpaceFromQuery(() => state.space, "space-1") };
});
vi.mock("@/lib/api/browser", () => ({ browserApi: api }));

import { SpaceOperationalMessagesSection } from "./space-operational-messages-section";

const ok = (data: unknown) => Promise.resolve({ data, response: new Response("{}") });

const assistantMessage = {
  id: "s-1",
  message: "Assistenten uppdateras i kväll.",
  severity: "warning",
  starts_at: "2026-11-18T04:00:00Z",
  ends_at: null,
  status: "active",
  created_at: "2026-11-18T04:00:00Z",
  updated_at: "2026-11-18T04:00:00Z",
  scope_type: "assistant",
  scope_id: "assistant-1",
  scope_name: "Avtalsstöd",
  space_id: "space-1",
  show_in_public: true,
  created_by: "ann@kommun.se"
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T04:00:00Z"));
  state.space = makeSpace({
    assistants: [
      { id: "assistant-1", name: "Avtalsstöd" },
      { id: "assistant-2", name: "Upphandlingsguiden" }
    ]
  });
  api.GET.mockImplementation(() => ok({ items: [assistantMessage] }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function openCreate() {
  renderInApp(<SpaceOperationalMessagesSection />);
  await screen.findByRole("table", { name: "Driftmeddelanden" });
  fireEvent.click(screen.getByRole("button", { name: "Nytt meddelande" }));
  const dialog = await screen.findByRole("dialog", { name: "Nytt driftmeddelande" });
  fireEvent.change(within(dialog).getByRole("textbox", { name: /^Meddelande/ }), {
    target: { value: "Underhåll." }
  });
  fireEvent.click(within(dialog).getByRole("switch", { name: /^Inget slut/ }));
  return dialog;
}

const publicSwitch = (dialog: HTMLElement) =>
  within(dialog).getByRole("switch", { name: /^Visa i publika/ }) as HTMLInputElement;

describe("SpaceOperationalMessagesSection", () => {
  it("follows a message's start and end in its status, without a reload", async () => {
    const answers = ["scheduled", "active", "ended"].map((status) => [
      { ...assistantMessage, status }
    ]);
    let reads = 0;
    api.GET.mockImplementation(() => ok({ items: answers[Math.min(reads++, answers.length - 1)] }));
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    renderInApp(<SpaceOperationalMessagesSection />);
    const badge = async (text: string) => {
      const table = await screen.findByRole("table", { name: "Driftmeddelanden" });
      expect(within(table).getByText(text)).toBeTruthy();
    };

    await badge("Schemalagt");
    await act(async () => vi.advanceTimersByTime(ACTIVE_MESSAGES_REFRESH_MS));
    await waitFor(() => badge("Aktivt"));
    await act(async () => vi.advanceTimersByTime(ACTIVE_MESSAGES_REFRESH_MS));
    await waitFor(() => badge("Avslutat"));
  });

  it("lists the space's messages with their target", async () => {
    const { container } = renderInApp(<SpaceOperationalMessagesSection />);
    const table = await screen.findByRole("table", { name: "Driftmeddelanden" });
    expect(api.GET).toHaveBeenCalledWith("/api/v1/spaces/{space_id}/operational-messages/", {
      params: { path: { space_id: "space-1" } }
    });
    const cells = within(within(table).getAllByRole("row")[1]!)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells.slice(0, 2)).toEqual(["Assistenten uppdateras i kväll.", "Assistent: Avtalsstöd"]);
    await expectNoAxeViolations(container);
  });

  it("shows a new message to everyone using the space, privately by default", async () => {
    const dialog = await openCreate();
    expect(
      (within(dialog).getByRole("radio", { name: "Alla som använder ytan" }) as HTMLInputElement)
        .checked
    ).toBe(true);
    expect(publicSwitch(dialog).checked).toBe(false);

    api.POST.mockImplementation(() => ok(assistantMessage));
    fireEvent.click(within(dialog).getByRole("button", { name: "Spara" }));
    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/api/v1/spaces/{space_id}/operational-messages/", {
        params: { path: { space_id: "space-1" } },
        body: {
          message: "Underhåll.",
          severity: "info",
          starts_at: "2026-11-18T04:00:00.000Z",
          ends_at: null,
          scope_type: "space",
          scope_id: "space-1",
          show_in_public: false
        }
      })
    );
  });

  it("targets one of the space's assistants, public by default", async () => {
    const dialog = await openCreate();
    fireEvent.click(within(dialog).getByRole("radio", { name: "De som använder en assistent" }));
    expect(publicSwitch(dialog).checked).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Spara" }));
    const assistant = within(dialog).getByRole("combobox", { name: /^Assistent/ });
    expect(document.activeElement).toBe(assistant);
    expect(within(dialog).getByText("Välj en assistent.")).toBeTruthy();
    expect(api.POST).not.toHaveBeenCalled();

    fireEvent.click(assistant);
    fireEvent.click(await screen.findByRole("option", { name: "Upphandlingsguiden" }));
    api.POST.mockImplementation(() => ok(assistantMessage));
    fireEvent.click(within(dialog).getByRole("button", { name: "Spara" }));
    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith(
        "/api/v1/spaces/{space_id}/operational-messages/",
        expect.objectContaining({
          body: expect.objectContaining({
            scope_type: "assistant",
            scope_id: "assistant-2",
            show_in_public: true
          })
        })
      )
    );
  });
});
