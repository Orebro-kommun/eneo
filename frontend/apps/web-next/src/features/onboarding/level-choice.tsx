import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { SettingsGroup, SettingsRow } from "@/components/composites/settings-rows";
import { useAppContext } from "@/components/providers/app-context";
import { browserApi } from "@/lib/api/browser";
import { unwrap } from "@/lib/api/errors";
import { sessionKeys } from "@/lib/api/session";
import { toastApiError } from "@/lib/api/toast";
import { toast } from "@/lib/toast";
import { useInterfaceLevel, useLevelChoiceAvailable, type InterfaceLevel } from "./interface-level";

// The simpler level first, as the questions present it.
const LEVELS: readonly InterfaceLevel[] = ["standard", "advanced"];

function isInterfaceLevel(value: string): value is InterfaceLevel {
  return (LEVELS as readonly string[]).includes(value);
}

/**
 * A level's description at body size: Astryx sets a radio item's description
 * smaller, and these say what the level hides, which is the point of the choice.
 */
function LevelDescription({ children }: { children: React.ReactNode }) {
  return <span className="text-sm">{children}</span>;
}

/** The label of a level, for the choice and Konto's index summary. */
export function useInterfaceLevelLabel(level: InterfaceLevel): string {
  const t = useTranslations();
  return level === "standard" ? t("interface_level_standard") : t("interface_level_advanced");
}

/**
 * The user's level, saved as it is chosen: shown at once, put back if saving
 * fails. The backend's answer replaces the session's onboarding state, so the
 * navigation follows without a reload. Choosing before the questions have
 * been answered counts as answering them.
 */
export function InterfaceLevelChoice() {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const saved = useInterfaceLevel();
  const [choosing, setChoosing] = useState<InterfaceLevel | null>(null);
  const level = choosing ?? saved;

  async function choose(next: string) {
    if (!isInterfaceLevel(next) || next === level || choosing !== null) return;
    setChoosing(next);
    try {
      const state = await unwrap(
        browserApi.PUT("/api/v1/onboarding/level/", { body: { level: next } })
      );
      queryClient.setQueryData(sessionKeys.onboarding, state);
      toast.success(t("interface_level_saved"));
    } catch (error) {
      toastApiError(error, t);
    } finally {
      setChoosing(null);
    }
  }

  return (
    <RadioList
      label={t("interface_level_choice")}
      isLabelHidden
      value={level}
      onChange={(next) => {
        void choose(next);
      }}
    >
      <RadioListItem
        value="standard"
        label={t("interface_level_standard")}
        description={
          <LevelDescription>
            {t.rich("interface_level_standard_description", { br: () => <br /> })}
          </LevelDescription>
        }
      />
      <RadioListItem
        value="advanced"
        label={t("interface_level_advanced")}
        description={
          <LevelDescription>{t("interface_level_advanced_description")}</LevelDescription>
        }
      />
    </RadioList>
  );
}

/** The choice as a row of Profil (from 1024 px), where onboarding offers it. */
export function InterfaceLevelRow() {
  const t = useTranslations();
  if (!useLevelChoiceAvailable()) return null;
  return (
    <SettingsRow
      title={t("interface_level_choice")}
      description={t("interface_level_choice_description")}
    >
      <InterfaceLevelChoice />
    </SettingsRow>
  );
}

/**
 * `/account/level`: Konto's page for the choice below 1024 px. Reached by a
 * direct link where there is no choice (onboarding off, or an admin), it says
 * why instead.
 */
export function AccountInterfaceLevel() {
  const t = useTranslations();
  const { can } = useAppContext();
  const available = useLevelChoiceAvailable();
  return (
    <div data-pushed-section="">
      <SettingsGroup title={t("account_interface_level")}>
        {available ? (
          <SettingsRow
            title={t("interface_level_choice")}
            description={t("interface_level_choice_description")}
          >
            <InterfaceLevelChoice />
          </SettingsRow>
        ) : (
          <p className="text-ax-text-secondary text-sm">
            {can("admin") ? t("interface_level_admin") : t("interface_level_unavailable")}
          </p>
        )}
      </SettingsGroup>
    </div>
  );
}
