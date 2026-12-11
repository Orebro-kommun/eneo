import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { revealProblems } from "@/components/composites/field-problem";
import { browserApi } from "@/lib/api/browser";
import { unwrap } from "@/lib/api/errors";
import type { Schema } from "@/lib/api/models";
import { sessionKeys } from "@/lib/api/session";

type Answers = Schema<"OnboardingAnswers">;
type OnboardingState = Schema<"OnboardingStatePublic">;
type QuestionId = keyof Answers;

/**
 * The two questions in the order they are asked, with their answers from the
 * least to the most experienced. The points behind them live in the backend
 * (onboarding_models.py), which works out the level.
 */
const QUESTIONS = [
  {
    id: "work_preference",
    label: "onboarding_work_preference",
    options: [
      { value: "guided", label: "onboarding_work_preference_guided" },
      { value: "simple", label: "onboarding_work_preference_simple" },
      { value: "explore", label: "onboarding_work_preference_explore" },
      { value: "many_features", label: "onboarding_work_preference_many_features" }
    ]
  },
  {
    id: "ai_experience",
    label: "onboarding_ai_experience",
    options: [
      { value: "never", label: "onboarding_ai_experience_never" },
      { value: "tried", label: "onboarding_ai_experience_tried" },
      { value: "sometimes", label: "onboarding_ai_experience_sometimes" },
      { value: "regularly", label: "onboarding_ai_experience_regularly" }
    ]
  }
] as const satisfies readonly {
  id: QuestionId;
  label: string;
  options: readonly { value: Answers[QuestionId]; label: string }[];
}[];

type Step = "intro" | 0 | 1 | "result";

/** Room the dialog keeps from the window's edge when it moves over the page. */
const EDGE_GUTTER = 16;

/**
 * How far to move the dialog sideways so it sits over the page's own centre,
 * not the window's: beside the side navigation the chat is centred in what is
 * left, and a dialog centred in the window looked off to its left. Never so
 * far that the dialog leaves the window; nothing to move on a phone, which has
 * no side navigation. Measured again as the window or the navigation resizes.
 */
function usePageCentreShift(contentRef: React.RefObject<HTMLElement | null>): number {
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const page = document.getElementById("main-content");
    const dialog = contentRef.current?.closest("dialog");
    if (!page || !dialog) return;
    const measure = () => {
      const { left, width } = page.getBoundingClientRect();
      const wanted = left + width / 2 - window.innerWidth / 2;
      const room = Math.max(0, (window.innerWidth - dialog.offsetWidth) / 2 - EDGE_GUTTER);
      setShift(Math.round(Math.max(-room, Math.min(room, wanted))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    observer.observe(dialog);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [contentRef]);
  return shift;
}

/**
 * The onboarding questions, shown once to a user who has not answered them:
 * an introduction, one question per step, then the level the answers gave.
 * Mounted only while onboarding is required; finishing writes the backend's
 * answer into the session, which unmounts it and lets the navigation follow.
 *
 * Leaving (Hoppa över, Escape, the close button, a click outside) asks first,
 * as a step of the same dialog: confirmed, the standard level applies and
 * onboarding counts as done. On the result, leaving is finishing.
 */
export function OnboardingDialog({
  onFinish
}: {
  /** Called as the dialog closes with the saved state: answered, or left without answering. */
  onFinish?: (state: OnboardingState, how: "answered" | "skipped") => void;
} = {}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("intro");
  const [confirmingSkip, setConfirmingSkip] = useState(false);
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [unanswered, setUnanswered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<OnboardingState | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const shift = usePageCentreShift(contentRef);

  // Each step replaces the dialog's content: its heading takes focus, so a
  // screen reader reads the new question (Astryx focuses it only on open).
  const shown = confirmingSkip ? "skip" : step;
  const previous = useRef(shown);
  useEffect(() => {
    if (previous.current === shown) return;
    previous.current = shown;
    contentRef.current?.closest("dialog")?.querySelector<HTMLElement>("h2")?.focus();
  }, [shown]);

  function finish(state: OnboardingState, how: "answered" | "skipped") {
    onFinish?.(state, how);
    queryClient.setQueryData(sessionKeys.onboarding, state);
  }

  function requestClose() {
    if (saving) return;
    if (step === "result" && result) finish(result, "answered");
    else {
      setFailed(false);
      setConfirmingSkip(!confirmingSkip);
    }
  }

  function goTo(next: Step) {
    if (saving) return;
    setUnanswered(false);
    setFailed(false);
    setStep(next);
  }

  // A missing answer is explained at the question, not prevented with a
  // disabled button (WCAG 3.3.1); focus moves to the answers.
  function answered(index: 0 | 1): boolean {
    if (answers[QUESTIONS[index].id]) return true;
    revealProblems(
      () => setUnanswered(true),
      contentRef.current?.querySelector<HTMLElement>("fieldset, input[type=radio]")
    );
    return false;
  }

  async function save(
    request: () => Promise<OnboardingState>,
    then: (state: OnboardingState) => void
  ) {
    setSaving(true);
    setFailed(false);
    try {
      then(await request());
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  // Busy buttons stay enabled (aria-busy) and keep focus; a second press is ignored.
  function submit() {
    if (saving || !answered(1)) return;
    const { work_preference, ai_experience } = answers;
    if (!work_preference || !ai_experience) return;
    void save(
      () =>
        unwrap(
          browserApi.POST("/api/v1/onboarding/answers/", {
            body: { work_preference, ai_experience }
          })
        ),
      (state) => {
        setResult(state);
        setStep("result");
      }
    );
  }

  function skip() {
    if (saving) return;
    void save(
      () => unwrap(browserApi.POST("/api/v1/onboarding/skip/")),
      (state) => finish(state, "skipped")
    );
  }

  const question = typeof step === "number" ? QUESTIONS[step] : null;
  const level = result?.level === "advanced" ? "advanced" : "standard";

  const title = confirmingSkip
    ? t("onboarding_skip_title")
    : question
      ? t(question.label)
      : step === "result"
        ? t(
            level === "advanced"
              ? "onboarding_result_advanced_title"
              : "onboarding_result_standard_title"
          )
        : t("onboarding_intro_title");
  const subtitle =
    question && !confirmingSkip
      ? t("onboarding_progress", { current: (step as number) + 1, total: QUESTIONS.length })
      : undefined;

  const skipButton = <Button variant="ghost" label={t("skip")} onClick={requestClose} />;

  let body: React.ReactNode;
  // Hoppa över at the start of the footer, the way forward at its end.
  let leading: React.ReactNode = null;
  let actions: React.ReactNode;
  if (confirmingSkip) {
    body = <p>{t("onboarding_skip_description")}</p>;
    actions = (
      <>
        <Button label={t("onboarding_skip_return")} onClick={requestClose} />
        <Button
          variant="primary"
          label={t("onboarding_skip_confirm")}
          isLoading={saving}
          isInterruptible
          onClick={skip}
        />
      </>
    );
  } else if (question) {
    const index = step as 0 | 1;
    body = (
      <RadioList
        label={t(question.label)}
        isLabelHidden
        isRequired
        value={answers[question.id] ?? ""}
        onChange={(value) => {
          const option = question.options.find((candidate) => candidate.value === value);
          if (!option) return;
          setAnswers((current) => ({ ...current, [question.id]: option.value }));
          setUnanswered(false);
        }}
        status={
          unanswered ? { type: "error", message: t("onboarding_answer_required") } : undefined
        }
      >
        {question.options.map((option) => (
          <RadioListItem key={option.value} value={option.value} label={t(option.label)} />
        ))}
      </RadioList>
    );
    leading = skipButton;
    actions = (
      <>
        {index > 0 && <Button label={t("back")} onClick={() => goTo(0)} />}
        {index < QUESTIONS.length - 1 ? (
          <Button variant="primary" label={t("next")} onClick={() => answered(index) && goTo(1)} />
        ) : (
          <Button
            variant="primary"
            label={t("onboarding_show_result")}
            isLoading={saving}
            isInterruptible
            onClick={submit}
          />
        )}
      </>
    );
  } else if (step === "result") {
    body = (
      <div className="flex flex-col gap-3">
        <p>
          {t(
            level === "advanced"
              ? "onboarding_result_advanced_description"
              : "onboarding_result_standard_description"
          )}
        </p>
        <p className="text-ax-text-secondary">{t("onboarding_result_change")}</p>
      </div>
    );
    actions = <Button variant="primary" label={t("get_started")} onClick={requestClose} />;
  } else {
    body = <p>{t("onboarding_intro_description")}</p>;
    leading = skipButton;
    actions = <Button variant="primary" label={t("onboarding_start")} onClick={() => goTo(0)} />;
  }

  return (
    <Dialog
      isOpen
      onOpenChange={(open) => !open && requestClose()}
      purpose="form"
      width={520}
      // `translate`, not `transform`: Astryx's entrance animates transform, and the two add up.
      style={shift ? { translate: `${shift}px 0` } : undefined}
    >
      <Layout
        height="auto"
        header={<DialogHeader title={title} subtitle={subtitle} onOpenChange={requestClose} />}
        content={
          <LayoutContent>
            <div ref={contentRef} className="flex flex-col gap-4">
              {failed && <Banner role="alert" status="error" title={t("onboarding_failed")} />}
              {body}
            </div>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <div className="flex flex-wrap items-center gap-2">
              {leading}
              <span className="ms-auto flex flex-wrap justify-end gap-2">{actions}</span>
            </div>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
