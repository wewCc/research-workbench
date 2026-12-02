import type { EChartsOption } from "echarts";
import { Empty } from "./base";
import { Plot } from "./plot";
import { Pager, usePage, PAGE_SIZE } from "./pagination";

type Resource = { label: string; ids: string[]; count?: number };
export function ResourceChart({
  rows,
  onPick,
}: {
  rows: Resource[];
  onPick: (row: Resource) => void;
}) {
  const page = usePage(rows.length, rows[0]?.label ?? "");
  if (!rows.length) return <Empty>所选范围暂无数据</Empty>;
  const shown = rows.slice(page.start, page.start + PAGE_SIZE);
  function pick(name: string) {
    const row = shown.find((r) => r.label === name);
    if (row) onPick(row);
  }
  // A duplicate title needs its short identifier; unique titles read better on their own.
  const short = (s: string) => s.replace(/ · [0-9a-f]{4}$/i, "");
  const titles = new Set<string>(),
    duplicates = new Set<string>();
  for (const r of rows) {
    const title = short(r.label);
    if (titles.has(title)) duplicates.add(title);
    titles.add(title);
  }
  const display = (s: string) => (duplicates.has(short(s)) ? s : short(s));
  const option: EChartsOption = {
    grid: { left: 146, right: 40, top: 12, bottom: 26 },
    tooltip: {
      trigger: "item",
      confine: true,
      renderMode: "richText",
      formatter: (params) => {
        const p = Array.isArray(params) ? params[0] : params;
        return display(p.name) + "\n关联记录  " + p.value + " 条";
      },
    },
    xAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { type: "dashed", opacity: 0.55 } },
    },
    yAxis: {
      type: "category",
      data: shown.map((r) => r.label),
      inverse: true,
      triggerEvent: true,
      axisLabel: {
        formatter: display,
        width: 130,
        overflow: "truncate",
        interval: 0,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: "bar",
        name: "关联记录",
        data: shown.map((r) => r.count ?? r.ids.length),
        barMaxWidth: 18,
        itemStyle: { color: "#488b7c", borderRadius: [0, 3, 3, 0] },
        label: { show: true, position: "right" },
      },
    ],
  };
  return (
    <>
      <Plot
        option={option}
        label="资源关联记录数排行（条）"
        height={Math.max(150, shown.length * 36 + 48)}
        onItem={pick}
      />
      <Pager page={page} />
      <details className="rank-data">
        <summary>查看本页数据</summary>
        {shown.map((r) => (
          <button className="line" key={r.label} onClick={() => onPick(r)}>
            <span>{display(r.label)}</span>
            <strong>{r.count ?? r.ids.length} 条</strong>
          </button>
        ))}
      </details>
    </>
  );
}
