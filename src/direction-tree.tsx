import {
  useLayoutEffect,
  useMemo,
  useRef,
  type PointerEvent,
  type RefObject,
} from "react";
import { Empty, type Edge, type RecordItem } from "./base";
import { recordType } from "./references";
import { PAGE_SIZE } from "./pagination";
import { useChartZoom } from "./graph-surface";

export type Branch = {
  key: string;
  title: string;
  kind: string;
  record?: string;
  children?: Branch[];
};
export type TreeView = {
  direction: string;
  open: Record<string, boolean>;
  pages: Record<string, number>;
};
export function initialTree(direction = ""): TreeView {
  return { direction, open: {}, pages: {} };
}
const types = new Set([
  "paper",
  "knowledge",
  "idea",
  "experiment",
  "tag",
  "category",
  "dataset",
  "metric",
  "direction",
]);
const isQuestion = (r: RecordItem) =>
  r.type === "knowledge" && r.data.kind === "研究问题";
const leaf = (r: RecordItem): Branch => ({
  key: r.id,
  title: r.title,
  kind: recordType(r),
  record: r.id,
});
const byTitle = (a: Branch, b: Branch) =>
  a.title.localeCompare(b.title, "zh-CN") || a.key.localeCompare(b.key);
function group(nodes: Branch[]): Branch[] {
  const groups = new Map<string, Branch[]>();
  for (const n of nodes) {
    const entries = groups.get(n.kind) || [];
    entries.push(n);
    groups.set(n.kind, entries);
  }
  return [...groups]
    .map(([kind, children]) => ({
      key: "group:" + kind,
      title: kind === "论文" ? "相关论文" : kind,
      kind: "分组",
      children: children.sort(byTitle),
    }))
    .sort(byTitle);
}
export function buildDirectionTree(
  direction: RecordItem,
  rows: RecordItem[],
  edges: Edge[],
): Branch {
  const records = new Map(
    rows.filter((r) => !r.deleted && types.has(r.type)).map((r) => [r.id, r]),
  );
  const adjacent = new Map<string, Set<string>>(),
    owned = new Map<string, Set<string>>();
  function add(index: Map<string, Set<string>>, key: string, value: string) {
    const ids = index.get(key) || new Set<string>();
    ids.add(value);
    index.set(key, ids);
  }
  for (const { a, b, kind } of edges) {
    if (!records.has(a) || !records.has(b) || a === b) continue;
    add(adjacent, a, b);
    add(adjacent, b, a);
    if (kind === "归属") add(owned, b, a);
  }
  const links = (id: string) =>
    [...(adjacent.get(id) || [])].map((key) => records.get(key)!);
  const direct = links(direction.id);
  const questions = new Map(direct.filter(isQuestion).map((r) => [r.id, r]));
  for (const paper of direct.filter((r) => r.type === "paper")) {
    for (const id of owned.get(paper.id) || []) {
      const r = records.get(id)!;
      if (isQuestion(r)) questions.set(id, r);
    }
  }
  // Only follow explicitly linked records. A paper's other notes are siblings,
  // and do not become evidence for every question asked about that paper.
  function branch(r: RecordItem): Branch {
    return {
      ...leaf(r),
      children: group(
        links(r.id)
          .filter((x) => x.id !== direction.id)
          .map(leaf),
      ),
    };
  }
  return {
    ...leaf(direction),
    children: [
      ...[...questions.values()].map(branch).sort(byTitle),
      ...group(
        direct
          .filter((r) => !questions.has(r.id))
          .map((r) =>
            r.type === "paper" || r.type === "idea" || r.type === "knowledge"
              ? branch(r)
              : leaf(r),
          ),
      ),
    ],
  };
}

const nodeWidth = 178,
  nodeHeight = 66,
  column = 218,
  rowHeight = 82,
  margin = 14;
type Point = {
  node: Branch;
  path: string;
  parent: string;
  x: number;
  y: number;
  open: boolean;
  page?: { index: number; total: number };
};
function layout(root: Branch, view: TreeView) {
  const points: Point[] = [];
  let nextRow = 0,
    maxDepth = 0;
  function visit(node: Branch, parent: string, depth: number) {
    const path = parent + "/" + encodeURIComponent(node.key);
    const open = view.open[path] ?? depth === 0;
    const point: Point = {
      node,
      path,
      parent,
      x: margin + depth * column,
      y: 0,
      open,
    };
    maxDepth = Math.max(maxDepth, depth);
    points.push(point);
    const kids = node.children || [];
    if (open && kids.length) {
      const total = Math.ceil(kids.length / PAGE_SIZE);
      const index = Math.min(total - 1, view.pages[path] || 0);
      const children = kids
        .slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE)
        .map((child) => visit(child, path, depth + 1));
      if (total > 1) {
        const pager = visit(
          { key: "pager", title: "分页", kind: "" },
          path,
          depth + 1,
        );
        pager.page = { index, total };
        children.push(pager);
      }
      point.y = (children[0].y + children[children.length - 1].y) / 2;
    } else point.y = margin + nextRow++ * rowHeight;
    return point;
  }
  visit(root, "", 0);
  return {
    points,
    width: 2 * margin + maxDepth * column + nodeWidth,
    height: 2 * margin + (nextRow - 1) * rowHeight + nodeHeight,
  };
}
const font = '"Segoe UI", "Microsoft YaHei", sans-serif';
function titleLines(text: string, ctx: CanvasRenderingContext2D): string[] {
  const lines = [""];
  for (const ch of text) {
    const i = lines.length - 1;
    if (ctx.measureText(lines[i] + ch).width <= nodeWidth - 49) lines[i] += ch;
    else if (i === 0) lines.push(ch);
    else {
      lines[i] = lines[i].trimEnd() + "…";
      break;
    }
  }
  return lines;
}

/** Capture the exact visible branches and pagination for report previews. */
export async function treePreview(svg: SVGSVGElement) {
  const image = new Image();
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  const scale = Math.min(
    1.5,
    1600 / image.naturalWidth,
    1000 / image.naturalHeight,
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

export function DirectionTree({
  root,
  view,
  change,
  inspect,
  svgRef,
  wheelZoom,
}: {
  root?: Branch;
  view: TreeView;
  change: (view: TreeView) => void;
  inspect: (n: Branch) => void;
  svgRef: RefObject<SVGSVGElement | null>;
  wheelZoom: boolean;
}) {
  const reveal = useRef("");
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const chart = useMemo(() => (root ? layout(root, view) : null), [root, view]);
  const {
    viewport: pane,
    drawing,
    scale,
  } = useChartZoom(wheelZoom, !!chart, false);
  const ctx = useMemo(() => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = "600 14px " + font;
    return c;
  }, []);
  useLayoutEffect(() => {
    const first = chart?.points.find((p) => p.parent === reveal.current);
    if (reveal.current && first && pane.current) {
      const viewport = pane.current;
      const right =
        drawing.current!.getBoundingClientRect().left +
        (first.x + nodeWidth + margin) * scale.current;
      const required =
        viewport.scrollLeft +
        right -
        viewport.getBoundingClientRect().left -
        viewport.clientWidth;
      if (required > pane.current.scrollLeft)
        pane.current.scrollLeft = required;
    }
    reveal.current = "";
  }, [chart]);
  if (!root || !chart)
    return (
      <Empty>先到「科研知识 → 研究方向」新建方向，再关联论文或研究问题。</Empty>
    );
  const position = new Map(chart.points.map((p) => [p.path, p]));
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const viewport = event.currentTarget;
    const rect = viewport.getBoundingClientRect();
    if (
      event.clientX >= rect.left + viewport.clientLeft + viewport.clientWidth ||
      event.clientY >= rect.top + viewport.clientTop + viewport.clientHeight
    )
      return;
    suppressClick.current = false;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
      moved: false,
    };
    // Keep the original node as the click target if this turns out to be a tap.
    (event.target as Element).setPointerCapture(event.pointerId);
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const viewport = event.currentTarget;
    const dx = event.clientX - gesture.x,
      dy = event.clientY - gesture.y;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      gesture.moved = true;
      suppressClick.current = true;
      viewport.dataset.dragging = "true";
      // Give even a small tree room to travel in both directions. Keep the
      // drawing at its original screen position when the margins are added.
      const surface = stage.current!;
      const before = drawing.current!.getBoundingClientRect();
      surface.style.padding =
        Math.max(0, viewport.clientHeight - 64) +
        "px " +
        Math.max(0, viewport.clientWidth - 64) +
        "px";
      const after = drawing.current!.getBoundingClientRect();
      gesture.left = viewport.scrollLeft + after.left - before.left;
      gesture.top = viewport.scrollTop + after.top - before.top;
    }
    viewport.scrollTo(gesture.left - dx, gesture.top - dy);
  }
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
  }
  function action(label: string, click: () => void) {
    return {
      role: "button",
      tabIndex: 0,
      "aria-label": label,
      onClick: click,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          click();
        }
      },
    };
  }
  return (
    <>
      <p className="muted">
        {root.children?.length
          ? "拖动画布可平移方向树。点节点向右展开或收起，点右上角的 ↗ 查看记录。研究问题来自本方向的直接关联及关联论文的归属记录。"
          : "此方向还没有关联内容。在方向详情中点「手动关联」，即可添加研究问题或论文。"}
      </p>
      <div
        className="direction-tree-scroll"
        style={{ height: chart.height + 34 }}
        ref={pane}
        role="region"
        aria-label="横向研究方向树"
        tabIndex={0}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onClickCapture={(event) => {
          if (suppressClick.current && event.detail > 0) {
            event.stopPropagation();
            event.preventDefault();
            suppressClick.current = false;
          }
        }}
      >
        <div className="direction-tree-stage" ref={stage}>
          <div className="direction-tree-drawing" ref={drawing}>
            <svg
              ref={svgRef}
              width={chart.width}
              height={chart.height}
              fontFamily={font}
              role="group"
              aria-label={root.title + "的研究方向树"}
            >
              {chart.points
                .filter((p) => p.parent)
                .map((p) => {
                  const prev = position.get(p.parent)!;
                  const x = prev.x + nodeWidth,
                    y = prev.y + nodeHeight / 2,
                    end = p.y + nodeHeight / 2,
                    mid = (x + p.x) / 2;
                  return (
                    <path
                      key={p.path}
                      fill="none"
                      stroke="var(--muted,#617871)"
                      opacity=".6"
                      d={`M ${x} ${y} C ${mid} ${y}, ${mid} ${end}, ${p.x} ${end}`}
                    />
                  );
                })}
              {chart.points.map(({ node, path, parent, x, y, open, page }) => {
                if (page)
                  return (
                    <g
                      key={path}
                      transform={`translate(${x} ${y + nodeHeight / 2})`}
                    >
                      <text
                        x="68"
                        y="5"
                        textAnchor="middle"
                        fontSize="13"
                        fill="var(--muted,#617871)"
                      >
                        {page.index + 1} / {page.total}
                      </text>
                      {[-1, 1].map((step) => {
                        const i = page.index + step;
                        const disabled = i < 0 || i >= page.total;
                        return (
                          <g
                            key={step}
                            {...(!disabled &&
                              action(step < 0 ? "上一页" : "下一页", () =>
                                change({
                                  ...view,
                                  pages: { ...view.pages, [parent]: i },
                                }),
                              ))}
                            transform={`translate(${step < 0 ? 0 : 100} -15)`}
                            opacity={disabled ? 0.35 : 1}
                          >
                            <rect
                              width="34"
                              height="30"
                              rx="5"
                              fill="var(--soft,#edf4f0)"
                            />
                            <text
                              x="17"
                              y="21"
                              textAnchor="middle"
                              fill="var(--ink,#203135)"
                            >
                              {step < 0 ? "‹" : "›"}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                const kids = node.children?.length || 0,
                  rootNode = !parent;
                const color = rootNode ? "white" : "var(--ink,#203135)";
                const toggle = () => {
                  if (!kids) return inspect(node);
                  if (!open) reveal.current = path;
                  change({ ...view, open: { ...view.open, [path]: !open } });
                };
                return (
                  <g key={path} transform={`translate(${x} ${y})`}>
                    <g
                      {...action(node.title, toggle)}
                      aria-expanded={kids ? open : undefined}
                    >
                      <title>{node.title}</title>
                      <rect
                        width={nodeWidth}
                        height={nodeHeight}
                        rx="9"
                        stroke="var(--line,#d7e1dc)"
                        fill={
                          rootNode
                            ? "#196554"
                            : node.record
                              ? "var(--paper,#fff)"
                              : "var(--soft,#edf4f0)"
                        }
                      />
                      <text
                        x="13"
                        y="18"
                        fontSize="11"
                        fill={rootNode ? "#d9efe7" : "var(--muted,#617871)"}
                      >
                        {node.kind}
                        {kids ? " · " + kids + " 项" : ""}
                      </text>
                      <text
                        x="13"
                        y="39"
                        fontSize="14"
                        fontWeight="600"
                        fill={color}
                      >
                        {titleLines(node.title, ctx).map((line, i) => (
                          <tspan key={i} x="13" dy={i ? 17 : 0}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                      {kids > 0 && (
                        <text
                          x={nodeWidth - 19}
                          y="47"
                          fontSize="20"
                          fill={color}
                        >
                          {open ? "−" : "+"}
                        </text>
                      )}
                    </g>
                    {node.record && kids > 0 && (
                      <g
                        {...action("查看" + node.title + "详情", () =>
                          inspect(node),
                        )}
                      >
                        <title>查看记录详情</title>
                        <rect
                          x={nodeWidth - 32}
                          width="32"
                          height="27"
                          fill="transparent"
                        />
                        <text
                          x={nodeWidth - 17}
                          y="19"
                          textAnchor="middle"
                          fill={color}
                        >
                          ↗
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </>
  );
}
