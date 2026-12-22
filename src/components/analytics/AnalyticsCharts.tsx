import { useTranslation } from "react-i18next";
import type { BurndownDayDto, MemberWorkloadDto, VelocitySprintDto } from "@/types/analytics";

function buildDiscontinuousPaths(
  points: Array<{ x: number; y: number | null }>,
): string[] {
  const segments: string[] = [];
  let current: string[] = [];
  for (const pt of points) {
    if (pt.y === null || Number.isNaN(pt.y)) {
      if (current.length > 0) {
        segments.push(current.join(" "));
        current = [];
      }
      continue;
    }
    const cmd = current.length === 0 ? "M" : "L";
    current.push(`${cmd}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
  }
  if (current.length > 0) {
    segments.push(current.join(" "));
  }
  return segments;
}

export function BurndownChart({ days }: { days: BurndownDayDto[] }) {
  const { t } = useTranslation();
  const width = 680;
  const height = 240;
  const pad = { top: 18, right: 20, bottom: 40, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const numericValues = days.flatMap((d) =>
    [d.scopeTasks, d.remainingTasks, d.acceptedDoneTasks].filter(
      (v): v is number => v !== null && Number.isFinite(v),
    ),
  );
  const maxVal = Math.max(1, ...numericValues);
  const yTicks = 4;

  const xAt = (idx: number) =>
    days.length <= 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (days.length - 1)) * plotW;
  const yAt = (val: number | null) =>
    val === null ? null : pad.top + plotH - (val / maxVal) * plotH;

  const scopePts = days.map((d, i) => ({ x: xAt(i), y: yAt(d.scopeTasks) }));
  const remainingPts = days.map((d, i) => ({ x: xAt(i), y: yAt(d.remainingTasks) }));
  const acceptedPts = days.map((d, i) => ({ x: xAt(i), y: yAt(d.acceptedDoneTasks) }));

  const labelStep = Math.max(1, Math.ceil(days.length / 7));

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg
          data-testid="burndown-svg"
          role="img"
          aria-labelledby="burndown-chart-title burndown-chart-desc"
          viewBox={`0 0 ${width} ${height}`}
          className="h-60 w-full min-w-[460px] text-muted-foreground"
        >
          <title id="burndown-chart-title">{t("analytics.burndown.title")}</title>
          <desc id="burndown-chart-desc">{t("analytics.burndown.svg_label")}</desc>

          {Array.from({ length: yTicks + 1 }).map((_, idx) => {
            const value = Math.round((maxVal * (yTicks - idx)) / yTicks);
            const y = pad.top + (idx / yTicks) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {value}
                </text>
              </g>
            );
          })}

          {days.map((d, idx) => {
            if (idx % labelStep !== 0 && idx !== days.length - 1) return null;
            return (
              <text
                key={d.date}
                x={xAt(idx)}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
              >
                {d.date.slice(5)}
              </text>
            );
          })}

          {days.map((d, idx) => {
            if (d.remainingTasks !== null) return null;
            const bandW = days.length <= 1 ? plotW : plotW / Math.max(1, days.length - 1);
            const x = Math.max(pad.left, xAt(idx) - bandW / 2);
            const w = Math.min(bandW, width - pad.right - x);
            return (
              <rect
                key={`gap-${d.date}`}
                x={x}
                y={pad.top}
                width={Math.max(4, w)}
                height={plotH}
                fill="currentColor"
                fillOpacity={0.08}
              />
            );
          })}

          {buildDiscontinuousPaths(scopePts).map((d, i) => (
            <path
              key={`scope-${i}`}
              d={d}
              fill="none"
              stroke="#64748b"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          ))}
          {buildDiscontinuousPaths(remainingPts).map((d, i) => (
            <path
              key={`rem-${i}`}
              d={d}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
            />
          ))}
          {buildDiscontinuousPaths(acceptedPts).map((d, i) => (
            <path
              key={`acc-${i}`}
              d={d}
              fill="none"
              stroke="#16a34a"
              strokeWidth="2"
            />
          ))}

          {remainingPts.map((pt, idx) =>
            pt.y === null ? null : (
              <circle key={`rdot-${idx}`} cx={pt.x} cy={pt.y} r="3" fill="#2563eb">
                <title>{`${days[idx].date}: ${days[idx].remainingTasks}`}</title>
              </circle>
            ),
          )}
          {acceptedPts.map((pt, idx) =>
            pt.y === null ? null : (
              <circle key={`adot-${idx}`} cx={pt.x} cy={pt.y} r="2.5" fill="#16a34a">
                <title>{`${days[idx].date}: ${days[idx].acceptedDoneTasks}`}</title>
              </circle>
            ),
          )}
        </svg>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
          {t("analytics.burndown.legend_remaining")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
          {t("analytics.burndown.legend_scope")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-green-600" />
          {t("analytics.burndown.legend_accepted")}
        </span>
      </div>
    </div>
  );
}

export function VelocityChart({ sprints }: { sprints: VelocitySprintDto[] }) {
  const { t } = useTranslation();
  const width = 680;
  const height = 240;
  const pad = { top: 18, right: 20, bottom: 52, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxTotal = Math.max(
    1,
    ...sprints.map(
      (s) =>
        (s.acceptedDoneTasks ?? 0) +
        (s.legacyDoneTasks ?? 0) +
        (s.selfAttestedDoneTasks ?? 0),
    ),
  );
  const slotW = plotW / Math.max(1, sprints.length);
  const barW = Math.min(48, Math.max(14, slotW * 0.56));
  const yTicks = 4;

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg
          data-testid="velocity-svg"
          role="img"
          aria-labelledby="velocity-chart-title velocity-chart-desc"
          viewBox={`0 0 ${width} ${height}`}
          className="h-60 w-full min-w-[460px] text-muted-foreground"
        >
          <title id="velocity-chart-title">{t("analytics.velocity.title")}</title>
          <desc id="velocity-chart-desc">{t("analytics.velocity.svg_label")}</desc>

          {Array.from({ length: yTicks + 1 }).map((_, idx) => {
            const value = Math.round((maxTotal * (yTicks - idx)) / yTicks);
            const y = pad.top + (idx / yTicks) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {value}
                </text>
              </g>
            );
          })}

          {sprints.map((s, idx) => {
            const cx = pad.left + slotW * idx + slotW / 2;
            const x = cx - barW / 2;
            const missing = s.coverageStatus !== "COMPLETE";
            const acc = s.acceptedDoneTasks ?? 0;
            const leg = s.legacyDoneTasks ?? 0;
            const self = s.selfAttestedDoneTasks ?? 0;
            const accH = (acc / maxTotal) * plotH;
            const legH = (leg / maxTotal) * plotH;
            const selfH = (self / maxTotal) * plotH;
            const baseY = pad.top + plotH;
            const shortName =
              s.sprintName.length > 14 ? `${s.sprintName.slice(0, 12)}…` : s.sprintName;

            return (
              <g key={s.sprintId}>
                {missing ? (
                  <>
                    <rect
                      x={x}
                      y={pad.top + plotH * 0.25}
                      width={barW}
                      height={plotH * 0.75}
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity={0.45}
                      strokeDasharray="4 3"
                      rx="3"
                    />
                    <text
                      x={cx}
                      y={pad.top + plotH * 0.65}
                      textAnchor="middle"
                      fontSize="12"
                      fill="currentColor"
                    >
                      —
                    </text>
                  </>
                ) : (
                  <>
                    {acc > 0 && (
                      <rect
                        x={x}
                        y={baseY - accH}
                        width={barW}
                        height={accH}
                        fill="#16a34a"
                        rx="2"
                      >
                        <title>{`${s.sprintName} accepted: ${acc}`}</title>
                      </rect>
                    )}
                    {leg > 0 && (
                      <rect
                        x={x}
                        y={baseY - accH - legH}
                        width={barW}
                        height={legH}
                        fill="#d97706"
                      >
                        <title>{`${s.sprintName} legacy: ${leg}`}</title>
                      </rect>
                    )}
                    {self > 0 && (
                      <rect
                        x={x}
                        y={baseY - accH - legH - selfH}
                        width={barW}
                        height={selfH}
                        fill="#7c3aed"
                      >
                        <title>{`${s.sprintName} self-attested: ${self}`}</title>
                      </rect>
                    )}
                  </>
                )}
                <text
                  x={cx}
                  y={height - 20}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                >
                  {shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-green-600" />
          {t("analytics.velocity.legend_accepted")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-600" />
          {t("analytics.velocity.legend_legacy")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-violet-600" />
          {t("analytics.velocity.legend_self_attested")}
        </span>
      </div>
    </div>
  );
}

export function WorkloadChart({ members }: { members: MemberWorkloadDto[] }) {
  const { t } = useTranslation();
  const width = 680;
  const rowH = 38;
  const pad = { top: 14, right: 32, bottom: 20, left: 150 };
  const height = Math.max(120, pad.top + pad.bottom + members.length * rowH);
  const plotW = width - pad.left - pad.right;
  const maxVal = Math.max(1, ...members.map((m) => Math.max(m.openTasks, m.overdueTasks)));

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg
          data-testid="workload-svg"
          role="img"
          aria-labelledby="workload-chart-title workload-chart-desc"
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] text-muted-foreground"
        >
          <title id="workload-chart-title">{t("analytics.workload.title")}</title>
          <desc id="workload-chart-desc">{t("analytics.workload.svg_label")}</desc>

          {members.map((m, idx) => {
            const y = pad.top + idx * rowH;
            const openW = (m.openTasks / maxVal) * plotW;
            const overdueW = (m.overdueTasks / maxVal) * plotW;
            const shortName = m.fullName.length > 18 ? `${m.fullName.slice(0, 16)}…` : m.fullName;

            return (
              <g key={m.memberId}>
                <text
                  x={pad.left - 10}
                  y={y + 18}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                >
                  {shortName}
                </text>
                <rect
                  x={pad.left}
                  y={y + 4}
                  width={Math.max(0, openW)}
                  height={11}
                  rx="2"
                  fill="#2563eb"
                >
                  <title>{`${m.fullName} open: ${m.openTasks}`}</title>
                </rect>
                <rect
                  x={pad.left}
                  y={y + 18}
                  width={Math.max(0, overdueW)}
                  height={9}
                  rx="2"
                  fill="#dc2626"
                >
                  <title>{`${m.fullName} overdue: ${m.overdueTasks}`}</title>
                </rect>
                <text
                  x={pad.left + Math.max(openW, overdueW) + 6}
                  y={y + 18}
                  fontSize="10"
                  fill="currentColor"
                >
                  {`${m.openTasks}/${m.overdueTasks}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
          {t("analytics.workload.legend_open")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-600" />
          {t("analytics.workload.legend_overdue")}
        </span>
      </div>
    </div>
  );
}
