// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionKeys } from "@/lib/api/session";
import messages from "@/lib/i18n/messages/sv.json";
import { expectNoAxeViolations } from "@/test/axe";
import { renderInApp, testQueryClient } from "@/test/render";
import { OnboardingDialog } from "./onboarding-dialog";

const api = vi.hoisted(() => ({ POST: vi.fn() }));
vi.mock("@/lib/api/browser", () => ({ browserApi: api }));

const ok = (data: unknown) => ({ data, response: new Response(null, { status: 200 }) });

beforeEach(() => {
  vi.clearAllMocks();
  api.POST.mockImplementation(async (path: string) =>
    path === "/api/v1/onboarding/skip/"
      ? ok({ required: false, level: "standard" })
      : ok({ required: false, level: "advanced" })
  );
});

function renderDialog() {
  const queryClient = testQueryClient();
  queryClient.setQueryData(sessionKeys.onboarding, { required: true, level: null });
  const utils = renderInApp(<OnboardingDialog />, { queryClient });
  return { ...utils, saved: () => queryClient.getQueryData(sessionKeys.onboarding) };
}

const button = (name: string) => screen.getByRole("button", { name });
const heading = () => screen.getByRole("heading", { level: 2 });
const answer = (label: string) => screen.getByRole("radio", { name: label });
const radioValues = () => screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"));

function answerBoth() {
  fireEvent.click(button(messages.onboarding_start));
  fireEvent.click(answer(messages.onboarding_work_preference_many_features));
  fireEvent.click(button(messages.next));
  fireEvent.click(answer(messages.onboarding_ai_experience_sometimes));
}

describe("OnboardingDialog", () => {
  it("asks the two questions, sends the answers and shows the level the backend gave", async () => {
    const { saved } = renderDialog();
    expect(heading().textContent).toBe(messages.onboarding_intro_title);

    fireEvent.click(button(messages.onboarding_start));
    expect(heading().textContent).toBe(messages.onboarding_work_preference);
    expect(screen.getByText("Fråga 1 av 2")).toBeTruthy();
    // The answers run from the least to the most experienced.
    expect(radioValues()).toEqual(["guided", "simple", "explore", "many_features"]);

    fireEvent.click(answer(messages.onboarding_work_preference_many_features));
    fireEvent.click(button(messages.next));
    expect(heading().textContent).toBe(messages.onboarding_ai_experience);
    expect(screen.getByText("Fråga 2 av 2")).toBeTruthy();
    expect(radioValues()).toEqual(["never", "tried", "sometimes", "regularly"]);

    fireEvent.click(answer(messages.onboarding_ai_experience_sometimes));
    fireEvent.click(button(messages.onboarding_show_result));

    await waitFor(() =>
      expect(heading().textContent).toBe(messages.onboarding_result_advanced_title)
    );
    expect(api.POST).toHaveBeenCalledWith("/api/v1/onboarding/answers/", {
      body: { work_preference: "many_features", ai_experience: "sometimes" }
    });
    // The navigation changes as the dialog closes, not behind it.
    expect(saved()).toEqual({ required: true, level: null });

    fireEvent.click(button(messages.get_started));
    expect(saved()).toEqual({ required: false, level: "advanced" });
  });

  it("moves focus to each new step's heading", () => {
    renderDialog();
    fireEvent.click(button(messages.onboarding_start));
    expect(document.activeElement).toBe(heading());
  });

  it("explains a missing answer at the question and stays there", () => {
    renderDialog();
    fireEvent.click(button(messages.onboarding_start));
    fireEvent.click(button(messages.next));

    expect(heading().textContent).toBe(messages.onboarding_work_preference);
    expect(screen.getByText(messages.onboarding_answer_required)).toBeTruthy();
    expect(screen.getAllByRole("radio")).toContain(document.activeElement);

    fireEvent.click(answer(messages.onboarding_work_preference_simple));
    expect(screen.queryByText(messages.onboarding_answer_required)).toBeNull();
  });

  it("keeps the answers when going back", () => {
    renderDialog();
    answerBoth();
    fireEvent.click(button(messages.back));
    expect(
      (answer(messages.onboarding_work_preference_many_features) as HTMLInputElement).checked
    ).toBe(true);
    fireEvent.click(button(messages.next));
    expect((answer(messages.onboarding_ai_experience_sometimes) as HTMLInputElement).checked).toBe(
      true
    );
  });

  it("asks before leaving, and goes back to the same question", () => {
    renderDialog();
    fireEvent.click(button(messages.onboarding_start));
    fireEvent.click(button(messages.skip));

    expect(heading().textContent).toBe(messages.onboarding_skip_title);
    expect(screen.getByText(messages.onboarding_skip_description)).toBeTruthy();
    expect(api.POST).not.toHaveBeenCalled();

    fireEvent.click(button(messages.onboarding_skip_return));
    expect(heading().textContent).toBe(messages.onboarding_work_preference);
  });

  it("gives the standard level when leaving is confirmed", async () => {
    const { saved } = renderDialog();
    fireEvent.click(button(messages.skip));
    fireEvent.click(button(messages.onboarding_skip_confirm));

    await waitFor(() => expect(saved()).toEqual({ required: false, level: "standard" }));
    expect(api.POST).toHaveBeenCalledWith("/api/v1/onboarding/skip/");
  });

  it("says so in the dialog when the answers cannot be saved, and lets the user try again", async () => {
    const { saved } = renderDialog();
    api.POST.mockResolvedValueOnce({
      error: { message: "Unavailable" },
      response: new Response(null, { status: 503 })
    });
    answerBoth();
    fireEvent.click(button(messages.onboarding_show_result));

    expect(
      (await screen.findByText(messages.onboarding_failed)).closest("[role=alert]")
    ).toBeTruthy();
    expect(heading().textContent).toBe(messages.onboarding_ai_experience);
    expect(saved()).toEqual({ required: true, level: null });

    fireEvent.click(button(messages.onboarding_show_result));
    await waitFor(() =>
      expect(heading().textContent).toBe(messages.onboarding_result_advanced_title)
    );
    expect(screen.queryByText(messages.onboarding_failed)).toBeNull();
  });

  it("sits over the page's centre beside the side navigation, not the window's", () => {
    const page = document.body.appendChild(document.createElement("main"));
    page.id = "main-content";
    // A 1260 px window whose side navigation takes the first 260 px.
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 260, y: 0, width: 1000, height: 800 })
    );
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(1260);
    try {
      renderDialog();
      const dialog = screen.getByRole("dialog");
      expect(dialog.style.translate).toBe("130px 0");
    } finally {
      page.remove();
      vi.restoreAllMocks();
    }
  });

  it("stays centred in the window without a page beside it", () => {
    renderDialog();
    expect(screen.getByRole("dialog").style.translate).toBe("");
  });

  it("has no axe violations on a question", async () => {
    const { baseElement } = renderDialog();
    fireEvent.click(button(messages.onboarding_start));
    await expectNoAxeViolations(baseElement);
  });
});
