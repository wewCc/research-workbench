import {
  Children,
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 10;
export const DocumentView = createContext<"list" | "preview" | "export">(
  "list",
);

export function usePage(length: number, reset: string) {
  const [state, set] = useState({ reset, index: 0 });
  const pages = Math.max(1, Math.ceil(length / PAGE_SIZE));
  const index = state.reset === reset ? Math.min(state.index, pages - 1) : 0;
  if (state.reset !== reset || state.index !== index) set({ reset, index });
  return {
    index,
    pages,
    total: length,
    start: index * PAGE_SIZE,
    change: (index: number, nextReset = reset) =>
      set({ reset: nextReset, index }),
  };
}

export function Pager({
  page,
  compact = false,
}: {
  page: ReturnType<typeof usePage>;
  compact?: boolean;
}) {
  if (page.total < 2) return null;
  const count = (
    <small>
      共 {page.total} 条 · 每页 {PAGE_SIZE} 条
    </small>
  );
  if (page.pages === 1)
    return (
      <div className="pager single-page">
        {count}
        <span>1 / 1 页</span>
      </div>
    );
  return (
    <nav className="pager" aria-label="分页">
      {!compact && count}
      <button
        type="button"
        aria-label="上一页"
        disabled={!page.index}
        onClick={() => page.change(page.index - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <span aria-live="polite">
        {page.index + 1} / {page.pages} 页
      </span>
      <button
        type="button"
        aria-label="下一页"
        disabled={page.index + 1 >= page.pages}
        onClick={() => page.change(page.index + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}

export function Paged({
  children,
  reset = "",
  columns,
  page: controlledPage,
}: {
  children: ReactNode;
  reset?: string;
  columns?: number;
  page?: ReturnType<typeof usePage>;
}) {
  const all = Children.toArray(children);
  const first = all[0];
  const localPage = usePage(
    all.length,
    reset + (typeof first === "object" && "key" in first ? first.key : ""),
  );
  const page = controlledPage ?? localPage;
  const mode = useContext(DocumentView);
  const full = mode === "export";
  const compact = mode === "preview";
  return (
    <>
      {full ? all : all.slice(page.start, page.start + PAGE_SIZE)}
      {!full &&
        (compact ? page.pages > 1 : all.length > 1) &&
        (columns ? (
          <tr>
            <td colSpan={columns}>
              <Pager page={page} compact={compact} />
            </td>
          </tr>
        ) : (
          <Pager page={page} compact={compact} />
        ))}
    </>
  );
}
