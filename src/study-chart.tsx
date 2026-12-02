import { useState } from "react";
import type { EChartsOption } from "echarts";
import { Empty, type RecordItem } from "./base";
import { Plot } from "./plot";

type PlanDay = { finished: number; total: number };
export type PlanStats = { days: PlanDay[]; finished: number; total: number };

export function StudyChart({
  days,
  rows,
  plans,
  compact = false,
}: {
  days: string[];
  rows: RecordItem[];
  plans?: PlanStats;
  compact?: boolean;
}) {
  const [metric, setMetric] = useState<"time" | "plan">("time");
  const plan = metric === "plan" && !!plans;
  const minutes = new Map<string, number>();
  for (const row of rows) {
    if (row.type === "study")
      minutes.set(
        row.data.date,
        (minutes.get(row.data.date) ?? 0) + Number(row.data.minutes),
      );
  }
  const values = days.map((date, i) => {
    if (!plan)
      return minutes.has(date) ? Number(minutes.get(date)!.toFixed(2)) : null;
    const d = plans.days[i];
    return d.total ? Number(((100 * d.finished) / d.total).toFixed(1)) : null;
  });
  const hasData = values.some((v) => v !== null);
  const total = values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const name = plan ? "计划完成率" : "学习时长";
  const bar = plan || compact;
  const color = plan ? "#5979a7" : "#338471";
  const option: EChartsOption = {
    grid: {
      left: compact ? 32 : 48,
      right: compact ? 10 : 24,
      top: compact ? 14 : 26,
      bottom: 26,
    },
    tooltip: {
      trigger: "axis",
      confine: true,
      renderMode: "richText",
      axisPointer: { type: bar ? "shadow" : "line" },
      formatter: (params) => {
        const p = Array.isArray(params) ? params[0] : params;
        if (!p) return "";
        const index = p.dataIndex,
          v = values[index];
        return (
          days[index] +
          "\n" +
          (plan
            ? v === null
              ? "当日无计划"
              : "已完成 " +
                plans.days[index].finished +
                " / " +
                plans.days[index].total +
                " 项（" +
                v +
                "%）"
            : v === null
              ? "当日无学习记录"
              : "学习时长  " + v + " 分钟")
        );
      },
    },
    xAxis: {
      type: "category",
      data: days,
      boundaryGap: bar || days.length === 1,
      axisTick: { show: false },
      axisLabel: {
        formatter: (date: string) => date.slice(5),
        hideOverlap: true,
      },
    },
    yAxis: {
      type: "value",
      name: !compact && !plan ? "分钟" : "",
      nameGap: 10,
      min: 0,
      max: plan
        ? 100
        : Math.max(...values.map((v) => v ?? 0)) === 0
          ? 1
          : undefined,
      splitNumber: compact ? 2 : 4,
      interval: plan ? 25 : undefined,
      axisLabel: { formatter: plan ? "{value}%" : "{value}" },
      splitLine: { lineStyle: { type: "dashed", opacity: 0.55 } },
    },
    series: [
      bar
        ? {
            name,
            type: "bar",
            data: values,
            barMaxWidth: compact ? 22 : 50,
            label: {
              show: plan && days.length <= 7,
              position: "top",
              formatter: "{c}%",
            },
            itemStyle: { color, borderRadius: [3, 3, 0, 0] },
            showBackground: false,
          }
        : {
            name,
            type: "line",
            data: values,
            connectNulls: false,
            showSymbol: true,
            symbol: "circle",
            symbolSize: 7,
            lineStyle: { width: 3, color },
            itemStyle: { color },
            areaStyle: { color, opacity: 0.08 },
          },
    ],
  };
  return (
    <>
      {!compact && (
        <div className="sectionhead study-chart-head">
          <h2>{plan ? "同期计划完成率" : "实际学习时长"}</h2>
          {plans && (
            <div
              className="chart-switch"
              role="group"
              aria-label="学习统计指标"
            >
              <button aria-pressed={!plan} onClick={() => setMetric("time")}>
                学习时长
              </button>
              <button aria-pressed={plan} onClick={() => setMetric("plan")}>
                计划完成率
              </button>
            </div>
          )}
        </div>
      )}
      {hasData ? (
        <>
          <div className="chart-summary">
            <strong>
              {plan
                ? "已完成 " + plans.finished + " / " + plans.total + " 项"
                : "累计 " + Number(total.toFixed(2)) + " 分钟"}
            </strong>
            {!compact && (
              <small>
                {days.length === 1
                  ? days[0]
                  : days[0] + " 至 " + days[days.length - 1]}
              </small>
            )}
          </div>
          <Plot
            label={name + (plan ? "（%）" : "（分钟）")}
            height={compact ? 112 : 248}
            option={option}
          />
        </>
      ) : (
        <Empty>{plan ? "此区间暂无计划" : "此区间暂无学习记录"}</Empty>
      )}
    </>
  );
}
