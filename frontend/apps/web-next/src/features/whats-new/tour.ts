import type { Locale, ReleaseEntry } from "@eneo/whats-new";

export type TourOutcome = "completed" | "cancelled" | "unavailable";
type SpotlightOutcome = "next" | "previous" | "closed" | "no-anchor";

export interface TourLabels {
  done: string;
  next: string;
  previous: string;
  progress: string;
  version: string;
}

/** One stop of a tour: the page it is on, its `data-tour` anchor and what the bubble says. */
export interface TourStop {
  href: string;
  anchor: string;
  title?: string;
  body: string;
}

/** A tour's button texts, and the badge above each bubble's title (Nyheter's version). */
export type StopLabels = Omit<TourLabels, "version"> & { badge?: string };

/** The release notes' "Visa mig" tour: the entries that point somewhere, in the user's language. */
export function runTour(
  candidates: ReleaseEntry[],
  locale: Locale,
  labels: TourLabels,
  navigate: (href: string) => void,
  signal: AbortSignal
): Promise<TourOutcome> {
  const stops = candidates.flatMap(({ showMe, title, body }) =>
    showMe
      ? [
          {
            // The React governance screen combines the Svelte configuration tab into one page.
            href:
              showMe.href === "/admin/personal-assistant/configuration"
                ? "/admin/personal-assistant"
                : showMe.href,
            anchor: showMe.anchor,
            title: title[locale] ?? title.en,
            body: body[locale] ?? body.en
          }
        ]
      : []
  );
  const { version, ...buttons } = labels;
  return runStops(stops, { ...buttons, badge: version }, navigate, signal);
}

/** A single stop is prechecked and navigated to before its anchor is highlighted. */
export async function runStops(
  stops: readonly TourStop[],
  labels: StopLabels,
  navigate: (href: string) => void,
  signal: AbortSignal
): Promise<TourOutcome> {
  const steps = [...stops];
  let index = 0;
  let direction: 1 | -1 = 1;
  let shown = false;

  try {
    while (index >= 0 && index < steps.length) {
      signal.throwIfAborted();
      const step = steps[index];
      if (!step) break;
      const href = step.href;

      // A denied or missing page must not interrupt the rest of the tour.
      const response = await fetch(href, { redirect: "manual", signal }).catch(() => null);
      if (!response || !response.ok) {
        steps.splice(index, 1);
        if (direction === -1) index--;
        continue;
      }

      signal.throwIfAborted();
      navigate(href);
      const element = await waitForAnchor(href, step.anchor, signal);
      const outcome = element
        ? await spotlight(element, step, labels, { index, total: steps.length }, signal)
        : "no-anchor";
      if (outcome === "closed") return "cancelled";
      if (outcome === "no-anchor") {
        steps.splice(index, 1);
        if (direction === -1) index--;
        continue;
      }
      shown = true;
      direction = outcome === "previous" ? -1 : 1;
      index += direction;
    }
    return shown ? "completed" : "unavailable";
  } catch (error) {
    if (signal.aborted) return "cancelled";
    throw error;
  }
}

/** Navigation is asynchronous; observe only the intended route and anchor. */
function waitForAnchor(
  href: string,
  anchor: string,
  signal: AbortSignal
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const targetPath = new URL(href, window.location.href).pathname;
    let finished = false;
    const finish = (element: HTMLElement | null) => {
      if (finished) return;
      finished = true;
      observer.disconnect();
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      resolve(element);
    };
    const check = () => {
      if (window.location.pathname !== targetPath) return;
      // An anchor may sit on both a layout's variants (the desktop and the
      // phone header), one hidden in CSS: the one on screen is the stop.
      const element = [...document.querySelectorAll<HTMLElement>(`[data-tour="${anchor}"]`)].find(
        (candidate) => candidate.checkVisibility?.() ?? true
      );
      if (element) finish(element);
    };
    const abort = () => finish(null);
    const observer = new MutationObserver(check);
    const timeout = setTimeout(() => finish(null), 2500);
    signal.addEventListener("abort", abort, { once: true });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tour"]
    });
    if (signal.aborted) abort();
    else check();
  });
}

async function spotlight(
  element: HTMLElement,
  stop: TourStop,
  labels: StopLabels,
  progress: { index: number; total: number },
  signal: AbortSignal
): Promise<SpotlightOutcome> {
  const [{ driver }] = await Promise.all([
    import("driver.js"),
    import("driver.js/dist/driver.css")
  ]);
  if (signal.aborted) return "closed";
  return new Promise((resolve, reject) => {
    let finished = false;
    const isFirst = progress.index === 0;
    const isLast = progress.index === progress.total - 1;
    const finish = (outcome: SpotlightOutcome) => {
      if (finished) return;
      finished = true;
      signal.removeEventListener("abort", abort);
      window.removeEventListener("keyup", navigate);
      tour.destroy();
      if (!signal.aborted && element.isConnected) {
        const focusTarget =
          element.querySelector<HTMLElement>(
            'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          ) ?? element;
        if (focusTarget === element && !element.hasAttribute("tabindex")) element.tabIndex = -1;
        focusTarget.focus({ preventScroll: true });
      }
      resolve(outcome);
    };
    const abort = () => finish("closed");
    const navigate = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") finish("next");
      else if (event.key === "ArrowLeft" && !isFirst) finish("previous");
    };
    const tour = driver({
      animate: true,
      allowKeyboardControl: false,
      overlayOpacity: 0.55,
      stagePadding: 8,
      stageRadius: 8,
      showButtons: progress.total > 1 ? ["previous", "next", "close"] : ["next", "close"],
      disableButtons: isFirst ? ["previous"] : [],
      showProgress: progress.total > 1,
      progressText: labels.progress,
      nextBtnText: labels.next,
      prevBtnText: labels.previous,
      doneBtnText: isLast ? labels.done : labels.next,
      // A tap beside the popover must not throw the tour away (a finger is not a mouse):
      // the close button, Escape and the abort signal still end it.
      overlayClickBehavior: "none",
      popoverClass: "eneo-spotlight",
      steps: [
        {
          element,
          popover: { title: stop.title, description: stop.body }
        }
      ],
      onPopoverRender: (popover) => {
        if (labels.badge) {
          const badge = document.createElement("span");
          badge.className = "eneo-spotlight-version";
          badge.textContent = labels.badge;
          popover.title.before(badge);
        }
        if (progress.total > 1) {
          popover.progress.textContent = labels.progress
            .replace("{current}", String(progress.index + 1))
            .replace("{total}", String(progress.total));
          if (!isFirst) {
            popover.previousButton.disabled = false;
            popover.previousButton.classList.remove("driver-popover-btn-disabled");
          }
        }
        queueMicrotask(() => {
          if (!signal.aborted && popover.wrapper.isConnected) popover.nextButton.focus();
        });
      },
      onNextClick: () => finish("next"),
      onPrevClick: () => {
        if (!isFirst) finish("previous");
      },
      onDestroyStarted: () => finish("closed")
    });
    signal.addEventListener("abort", abort, { once: true });
    window.addEventListener("keyup", navigate);
    try {
      element.scrollIntoView({ block: "center" });
      tour.drive();
    } catch (error) {
      reject(error);
      finish("closed");
    }
  });
}
