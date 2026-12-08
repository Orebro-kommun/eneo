import { useCallback } from "react";
import { useAppContext, type AppContextData } from "@/components/providers/app-context";
import type { SpaceSectionId } from "@/features/spaces/frame/space-sections";

/** The level onboarding gives a user: fewer ways in (standard) or all of them. */
export type InterfaceLevel = "standard" | "advanced";

/**
 * The navigation the standard level hides, in one place so the list is easy
 * to change. Only the way there is hidden: direct links still work and the
 * backend's permissions are unchanged.
 *
 * - `shared-spaces`: Delat in the top bar, the side navigation's Delat section
 *   (its spaces, Skapa yta and Dina ytor) and the shared spaces and Skapa yta
 *   in the ⌘K palette.
 * - `api-keys`, `integrations`: Mina API-nycklar and Integrationer in the
 *   profile menu, Konto's side navigation and Konto's index.
 * - `personal-apps`, `personal-skills`: the personal space's Appar and Skills
 *   (its side navigation, tabs and phone index). Other spaces keep theirs.
 */
export const HIDDEN_AT_STANDARD = [
  "shared-spaces",
  "api-keys",
  "integrations",
  "personal-apps",
  "personal-skills"
] as const;

export type LevelGatedNav = (typeof HIDDEN_AT_STANDARD)[number];

/**
 * The level that applies. With onboarding off for the organisation everyone
 * has the advanced level, as before onboarding existed. A level of null (the
 * questions not yet answered, or the state unavailable) shows everything too.
 * The backend already answers "advanced" for admins.
 */
export function interfaceLevel({
  settings,
  onboarding
}: Pick<AppContextData, "settings" | "onboarding">): InterfaceLevel {
  if (!settings.onboarding_enabled) return "advanced";
  return onboarding.level === "standard" ? "standard" : "advanced";
}

export function useInterfaceLevel(): InterfaceLevel {
  return interfaceLevel(useAppContext());
}

/**
 * Whether the user can choose a level under Konto: onboarding is on for the
 * organisation and the user is not an admin (admins always have the advanced
 * level, and the backend stores no level for them).
 */
export function useLevelChoiceAvailable(): boolean {
  const { settings, can } = useAppContext();
  return Boolean(settings.onboarding_enabled) && !can("admin");
}

/** Whether a piece of navigation shows at the user's level. */
export function useNavShown(): (item: LevelGatedNav) => boolean {
  const level = useInterfaceLevel();
  return useCallback(
    (item: LevelGatedNav) =>
      level === "advanced" || !(HIDDEN_AT_STANDARD as readonly string[]).includes(item),
    [level]
  );
}

const PERSONAL_SECTIONS: Partial<Record<SpaceSectionId, LevelGatedNav>> = {
  apps: "personal-apps",
  skills: "personal-skills"
};

/**
 * For `spaceSections`: whether a section of `space` shows at the user's
 * level. Only the personal space's sections are gated.
 */
export function useSpaceSectionShown(space: {
  personal: boolean;
  organization: boolean;
}): (section: SpaceSectionId) => boolean {
  const navShown = useNavShown();
  const isPersonal = space.personal && !space.organization;
  return useCallback(
    (section: SpaceSectionId) => {
      const item = isPersonal ? PERSONAL_SECTIONS[section] : undefined;
      return item === undefined || navShown(item);
    },
    [isPersonal, navShown]
  );
}
