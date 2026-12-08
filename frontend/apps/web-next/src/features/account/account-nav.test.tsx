// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, expect, it, vi } from "vitest";
import { AppContextProvider } from "@/components/providers/app-context";
import messages from "@/lib/i18n/messages/sv.json";
import { expectNoAxeViolations } from "@/test/axe";
import { testAppContext } from "@/test/render";
import { AccountNav } from "@/features/account/account-nav";

const pathname = vi.hoisted(() => ({ current: "/account/api-keys" }));
vi.mock("@/lib/navigation", () => ({ usePathname: () => pathname.current }));

afterEach(cleanup);

function renderNav(appContext = testAppContext()) {
  return render(
    <IntlProvider locale="sv" messages={messages}>
      <AppContextProvider value={appContext}>
        <AccountNav />
      </AppContextProvider>
    </IntlProvider>
  );
}

it("is a named navigation of account pages with the current one marked", async () => {
  const { container } = renderNav();
  const nav = screen.getByRole("navigation", { name: "Kontoinställningar" });
  const links = within(nav).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/account",
    "/account/api-keys",
    "/account/integrations"
  ]);
  // Astryx tabs mark the current item with aria-current="true".
  expect(within(nav).getByRole("link", { name: "API-nycklar" }).getAttribute("aria-current")).toBe(
    "true"
  );
  await expectNoAxeViolations(container);
});

it("marks Profil on Konto's own pages, which hold what Profil holds", () => {
  pathname.current = "/account/appearance";
  renderNav();
  expect(screen.getByRole("link", { name: "Profil" }).getAttribute("aria-current")).toBe("true");
  pathname.current = "/account/api-keys";
});

it("leaves API-nycklar and Integrationer out at the standard level", () => {
  pathname.current = "/account/level";
  renderNav(
    testAppContext({ settings: { onboarding_enabled: true }, onboarding: { level: "standard" } })
  );
  const nav = screen.getByRole("navigation", { name: "Kontoinställningar" });
  expect(
    within(nav)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
  ).toEqual(["/account"]);
  // The level's page is one of Konto's own: Profil is current there.
  expect(screen.getByRole("link", { name: "Profil" }).getAttribute("aria-current")).toBe("true");
  pathname.current = "/account/api-keys";
});
