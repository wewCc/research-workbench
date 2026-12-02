import { useMemo } from "react";
import { Paged } from "./pagination";
import { Empty } from "./base";

export type Frequency = { label: string; ids: string[]; count?: number };
const width = 880,
  height = 320;
const font = '"Segoe UI", "Microsoft YaHei", sans-serif';
const inks = ["#166958", "#416d8a", "#775c83", "#765d37"];
const countOf = (w: Frequency) => w.count ?? w.ids.length;
type Placed = {
  row: Frequency;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  ink: number;
};

function placeWords(rows: Frequency[]) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const top = rows.slice(0, 40),
    max = countOf(top[0] || { ids: [], label: "" });
  const placed: Placed[] = [];
  for (const [index, row] of top.entries()) {
    let size = 15 + 38 * Math.sqrt(countOf(row) / Math.max(1, max));
    ctx.font = "600 " + size + "px " + font;
    const measured = ctx.measureText(row.label).width;
    size *= Math.min(1, (width - 32) / Math.max(1, measured));
    ctx.font = "600 " + size + "px " + font;
    const w = ctx.measureText(row.label).width + 12,
      h = size * 1.26 + 6;
    // Use the same deterministic layout for the interactive view and its saved preview.
    for (let step = 0; step < 2100; step++) {
      const a = step * 0.23 + index * 1.7,
        radius = step * 0.12;
      const x = width / 2 + 2.5 * radius * Math.cos(a);
      const y = height / 2 + radius * Math.sin(a);
      if (
        x - w / 2 < 0 ||
        x + w / 2 > width ||
        y - h / 2 < 0 ||
        y + h / 2 > height
      )
        continue;
      if (
        placed.some(
          (p) =>
            Math.abs(x - p.x) * 2 < w + p.w && Math.abs(y - p.y) * 2 < h + p.h,
        )
      )
        continue;
      placed.push({ row, x, y, w, h, size, ink: index % inks.length });
      break;
    }
  }
  return placed;
}
export function cloudPreview(rows: Frequency[]) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const p of placeWords(rows)) {
    ctx.fillStyle = inks[p.ink];
    ctx.font = "600 " + p.size + "px " + font;
    ctx.fillText(p.row.label, p.x, p.y);
  }
  return canvas.toDataURL("image/png");
}
export function KeywordCloud({
  rows,
  onPick,
}: {
  rows: Frequency[];
  onPick: (w: Frequency) => void;
}) {
  const layout = useMemo(() => placeWords(rows), [rows]);
  if (!rows.length) return <Empty>所选来源没有符合条件的关键词。</Empty>;
  return (
    <>
      <p className="muted">字号表示主题在所选记录中出现的次数。词条取自论文关键词、关联标签和知识条目；点击可查来源。</p>
      <div className="keyword-cloud" role="group" aria-label="关键词云图">
        {layout.map(({ row, x, y, size, ink }) => (
          <button
            key={row.label}
            className={"cloud-ink-" + ink}
            title={row.label + " · " + countOf(row) + " 次"}
            onClick={() => onPick(row)}
            style={{
              left: (100 * x) / width + "%",
              top: (100 * y) / height + "%",
              fontSize: (100 * size) / width + "cqw",
            }}
          >
            {row.label}
          </button>
        ))}
      </div>
      <h3>词频明细</h3>
      <table className="frequency-table">
        <thead>
          <tr>
            <th>关键词</th>
            <th>出现次数</th>
            <th>来源记录数</th>
          </tr>
        </thead>
        <tbody>
          <Paged columns={3}>
            {rows.map((w) => (
              <tr key={w.label}>
                <td>
                  <button className="text" onClick={() => onPick(w)}>
                    {w.label}
                  </button>
                </td>
                <td>{countOf(w)}</td>
                <td>{w.ids.length}</td>
              </tr>
            ))}
          </Paged>
        </tbody>
      </table>
    </>
  );
}
