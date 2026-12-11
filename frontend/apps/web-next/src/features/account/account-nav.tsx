import { Tab, TabList } from "@astryxdesign/core/TabList";
import { usePathname } from "@/lib/navigation";
import { useTranslations } from "use-intl";
import { useNavShown } from "@/features/onboarding/interface-level";

const PROFILE_PAGES = [
  "/account/appearance",
  "/account/copy-format",
  "/account/level",
  "/account/password"
];

/**
 * Account sub-pages as Astryx tabs in their navigation pattern: a named `nav`
 * landmark of links with the current page marked `aria-current`. The standard
 * level leaves API-nycklar and Integrationer out.
 */
export function AccountNav() {
  const t = useTranslations();
  const pathname = usePathname();
  const navShown = useNavShown();

  const items = [
    { href: "/account", label: t("profile") },
    ...(navShown("api-keys") ? [{ href: "/account/api-keys", label: t("api_keys") }] : []),
    ...(navShown("integrations")
      ? [{ href: "/account/integrations", label: t("integrations") }]
      : [])
  ];
  // Konto's own pages below 1024 px hold what Profil holds: there, at this width too.
  const current =
    items.find((item) => item.href === pathname)?.href ??
    (PROFILE_PAGES.includes(pathname) ? "/account" : "");

  return (
    <TabList
      value={current}
      // The tabs are links; navigating to them is what selects them.
      onChange={() => {}}
      hasDivider
      aria-label={t("shell_account_nav_label")}
    >
      {items.map((item) => (
        <Tab key={item.href} value={item.href} label={item.label} href={item.href} />
      ))}
    </TabList>
  );
}
