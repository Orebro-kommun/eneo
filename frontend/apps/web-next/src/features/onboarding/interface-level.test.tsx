// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderHookInApp, testAppContext } from "@/test/render";
import {
  HIDDEN_AT_STANDARD,
  interfaceLevel,
  useLevelChoiceAvailable,
  useNavShown,
  useSpaceSectionShown
} from "./interface-level";

const on = { onboarding_enabled: true };

describe("interfaceLevel", () => {
  it("is advanced while onboarding is off for the organisation, whatever was stored", () => {
    const context = testAppContext({ onboarding: { level: "standard" } });
    expect(interfaceLevel(context)).toBe("advanced");
  });

  it("follows the stored level while onboarding is on", () => {
    expect(
      interfaceLevel(testAppContext({ settings: on, onboarding: { level: "standard" } }))
    ).toBe("standard");
    expect(
      interfaceLevel(testAppContext({ settings: on, onboarding: { level: "advanced" } }))
    ).toBe("advanced");
  });

  it("shows everything before the questions are answered or when the state is unknown", () => {
    const context = testAppContext({ settings: on, onboarding: { required: true, level: null } });
    expect(interfaceLevel(context)).toBe("advanced");
  });
});

describe("useNavShown", () => {
  it("hides every listed piece of navigation at the standard level", () => {
    const appContext = testAppContext({ settings: on, onboarding: { level: "standard" } });
    const { result } = renderHookInApp(() => useNavShown(), { appContext });
    for (const item of HIDDEN_AT_STANDARD) expect(result.current(item)).toBe(false);
  });

  it("shows all of it at the advanced level", () => {
    const appContext = testAppContext({ settings: on, onboarding: { level: "advanced" } });
    const { result } = renderHookInApp(() => useNavShown(), { appContext });
    for (const item of HIDDEN_AT_STANDARD) expect(result.current(item)).toBe(true);
  });
});

describe("useSpaceSectionShown", () => {
  const appContext = testAppContext({ settings: on, onboarding: { level: "standard" } });

  it("hides the personal space's Appar and Skills, and nothing else", () => {
    const { result } = renderHookInApp(
      () => useSpaceSectionShown({ personal: true, organization: false }),
      { appContext }
    );
    expect(result.current("apps")).toBe(false);
    expect(result.current("skills")).toBe(false);
    expect(result.current("overview")).toBe(true);
    expect(result.current("knowledge")).toBe(true);
  });

  it("leaves shared spaces and the organisation space as they are", () => {
    for (const space of [
      { personal: false, organization: false },
      { personal: false, organization: true }
    ]) {
      const { result } = renderHookInApp(() => useSpaceSectionShown(space), { appContext });
      expect(result.current("apps")).toBe(true);
      expect(result.current("skills")).toBe(true);
    }
  });
});

describe("useLevelChoiceAvailable", () => {
  it("offers the choice only with onboarding on, and never to an admin", () => {
    const choice = (appContext: ReturnType<typeof testAppContext>) =>
      renderHookInApp(() => useLevelChoiceAvailable(), { appContext }).result.current;
    expect(choice(testAppContext({ settings: on }))).toBe(true);
    expect(choice(testAppContext())).toBe(false);
    expect(choice(testAppContext({ settings: on, permissions: ["admin"] }))).toBe(false);
  });
});
