import { lazy, Suspense, useEffect, useRef } from "react";
import { useAppContext } from "@/components/providers/app-context";
import { useOnboardingTour } from "./onboarding-tour";

// Asked once per user: the dialog is its own chunk, fetched only when needed.
const OnboardingDialog = lazy(() =>
  import("./onboarding-dialog").then((module) => ({ default: module.OnboardingDialog }))
);

/**
 * Shows the onboarding questions while the backend says they are required
 * (never with onboarding off, never to an admin). Finishing or leaving writes
 * the new state into the session, which closes the dialog.
 *
 * A user who answered and got the standard level is shown the tour next; it
 * places focus on each stop. Otherwise the dialog had no trigger to give focus
 * back to, so `onFinished` places it.
 */
export function OnboardingGate({ onFinished }: { onFinished: () => void }) {
  const { required } = useAppContext().onboarding;
  const startTour = useOnboardingTour();
  const wasRequired = useRef(required);
  const tourNext = useRef(false);

  useEffect(() => {
    if (wasRequired.current && !required) {
      if (tourNext.current && startTour) {
        startTour()
          .then((outcome) => {
            if (outcome === "unavailable") onFinished();
          })
          .catch(onFinished);
      } else onFinished();
      tourNext.current = false;
    }
    wasRequired.current = required;
  }, [required, onFinished, startTour]);

  if (!required) return null;
  return (
    <Suspense fallback={null}>
      <OnboardingDialog
        onFinish={(state, how) => {
          tourNext.current = how === "answered" && state.level === "standard";
        }}
      />
    </Suspense>
  );
}
