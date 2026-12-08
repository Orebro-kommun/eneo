import { createFileRoute } from "@tanstack/react-router";
import { AccountInterfaceLevel } from "@/features/onboarding/level-choice";
import { routeTitle } from "@/lib/route-head";

export const Route = createFileRoute("/_app/account/level")({
  head: routeTitle("account_interface_level"),
  component: AccountInterfaceLevel
});
