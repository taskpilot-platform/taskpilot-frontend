import { useTranslation } from "react-i18next";
import type { AdaptiveWeightVector } from "@/types/admin";
import { formatShare } from "./adaptiveFormat";

const CRITERIA = [
  ["fitWeight", "p9_fit_weight"],
  ["loadWeight", "p9_load_weight"],
  ["performanceWeight", "p9_perf_weight"],
] as const;

/** Baseline and learned weight of each criterion, drawn on one shared scale. */
export function WeightComparison({ baseline, learned }: { baseline: AdaptiveWeightVector; learned: AdaptiveWeightVector }) {
  const { t, i18n } = useTranslation();
  const longest = Math.max(...CRITERIA.flatMap(([key]) => [baseline[key], learned[key]]));
  // The longest bar leaves room for its value at the end.
  const width = (value: number) => `${(value / longest) * 80}%`;

  return (
    <section className="space-y-3.5" data-testid="weight-comparison">
      <h2 className="font-semibold">{t("admin.adaptive.weights_title")}</h2>
      <div className="flex gap-5 text-sm text-muted-foreground">
        <LegendItem className="bg-zinc-500" label={t("admin.adaptive.baseline")} />
        <LegendItem className="bg-blue-600 dark:bg-blue-400" label={t("admin.adaptive.learned")} />
      </div>
      {CRITERIA.map(([key, label]) => {
        const before = formatShare(baseline[key], i18n.language);
        const after = formatShare(learned[key], i18n.language);
        const name = t(`admin.adaptive.${label}`);
        return (
          <div
            key={key}
            title={`${name}: ${t("admin.adaptive.baseline")} ${before}, ${t("admin.adaptive.learned")} ${after}`}
            className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3"
          >
            <div className="text-sm font-medium">{name}</div>
            <div className="space-y-0.5 border-l">
              <Bar width={width(baseline[key])} className="bg-zinc-500" value={before} testId={`${key}-baseline`} />
              <Bar
                width={width(learned[key])}
                className="bg-blue-600 dark:bg-blue-400"
                value={after}
                strong
                testId={`${key}-learned`}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Bar({ width, className, value, strong, testId }: { width: string; className: string; value: string; strong?: boolean; testId: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`h-3 rounded-r ${className}`} style={{ width }} />
      <span data-testid={testId} className={`text-sm tabular-nums ${strong ? "font-semibold" : "text-muted-foreground"}`}>
        {value}
      </span>
    </div>
  );
}

function LegendItem({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={`h-3 w-3 rounded-sm ${className}`} />
      {label}
    </span>
  );
}
