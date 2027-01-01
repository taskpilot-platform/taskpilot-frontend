import { useTranslation } from "react-i18next";

const STEPS = ["learn", "check", "approve", "activate"] as const;

interface LearningStepsProps {
  /** 1 to 4 for the step in progress, 5 once the weights are in use. */
  current: number;
  trainCount: number;
  holdoutCount: number;
}

export function LearningSteps({ current, trainCount, holdoutCount }: LearningStepsProps) {
  const { t } = useTranslation();
  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="learning-steps">
      {STEPS.map((step, index) => {
        const number = index + 1;
        const done = current > number;
        const active = current === number;
        return (
          <li key={step} aria-current={active ? "step" : undefined} className="space-y-1.5">
            <div className={`h-1 rounded-full ${done ? "bg-emerald-600" : active ? "bg-primary" : "bg-border"}`} />
            <div className={`text-sm ${active ? "font-bold" : done ? "font-medium" : "text-muted-foreground"}`}>
              {number}. {t(`admin.adaptive.step.${step}`)}
            </div>
            <div className="text-xs text-muted-foreground">
              {done
                ? t("admin.adaptive.step.done")
                : t(`admin.adaptive.step.${step}_note`, { train: trainCount, holdout: holdoutCount })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
