import { lessonStepCount, type LessonStep } from "./lessonSteps";

export function CastLessonCard({
  step,
  ready,
  body,
  onNext,
  onSkip,
}: {
  readonly step: LessonStep;
  readonly ready: boolean;
  readonly body?: string;
  readonly onNext: () => void;
  readonly onSkip: () => void;
}) {
  const waiting = step.action !== "read" && step.action !== "lock" && !ready;
  const copy = body ?? (ready && step.readyBody ? step.readyBody : step.body);
  return (
    <section
      className="chain-lesson-card"
      role="dialog"
      aria-labelledby="cast-lesson-title"
    >
      <p className="chain-lesson-kicker">
        {step.group} of {lessonStepCount}
      </p>
      <h2 id="cast-lesson-title" className="chain-lesson-title">
        {step.title}
      </h2>
      <p className="chain-lesson-detail">{copy}</p>
      <div className="chain-lesson-actions">
        <button type="button" className="chain-text-button" onClick={onSkip}>
          Skip the lesson
        </button>
        {step.action === "lock" ? (
          <p className="chain-lesson-wait">Enter locks the stamp.</p>
        ) : (
          <button
            type="button"
            className="primary-button compact"
            onClick={onNext}
            disabled={waiting}
          >
            {waiting ? step.waitingLabel : "Next"}
          </button>
        )}
      </div>
    </section>
  );
}
