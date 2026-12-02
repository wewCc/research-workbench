import { PAGE_SIZE, Pager, usePage } from "./pagination";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ListFilter, Search } from "lucide-react";
import type { RecordItem } from "./base";
import { recordType } from "./references";

export function SourceScope({
  rows,
  allLabel,
  value,
  onChange,
}: {
  rows: RecordItem[];
  allLabel: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const applied: string[] = value ? JSON.parse(value) : [];
  const [draft, setDraft] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  const open = draft !== null;
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setDraft(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  function close() {
    setDraft(null);
    trigger.current?.focus();
  }
  const sources = [
    ...Array.from(
      new Set<string>(
        rows
          .filter((r) => r.type === "paper" && r.data.folder)
          .map((r) => r.data.folder),
      ),
    ).map((dir) => ({ id: "dir:" + dir, title: dir, kind: "论文目录" })),
    ...rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: recordType(r),
    })),
  ];
  const filtered = sources.filter((s) =>
    (s.title + " " + s.kind)
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  const page = usePage(filtered.length, query + String(open));
  return (
    <div
      className="scopepicker"
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setDraft(null);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          setQuery("");
          setDraft(applied);
        }}
      >
        <ListFilter size={15} />
        {applied.length ? `已选 ${applied.length} 个来源` : allLabel}
        <ChevronDown size={14} />
      </button>
      {draft && (
        <div
          className="scope-popover"
          id={id}
          role="dialog"
          aria-label="选择来源范围"
        >
          <label className="scope-search">
            <Search size={15} />
            <input
              ref={search}
              aria-label="搜索来源"
              placeholder="搜索名称、目录或类型"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="scope-options">
            {filtered.slice(page.start, page.start + PAGE_SIZE).map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={draft.includes(s.id)}
                  onChange={(e) =>
                    setDraft(
                      e.target.checked
                        ? [...draft, s.id]
                        : draft.filter((x) => x !== s.id),
                    )
                  }
                />
                <span>{s.title}</span>
                <small>{s.kind}</small>
              </label>
            ))}
            {!filtered.length && (
              <p>
                {sources.length
                  ? "没有匹配的来源"
                  : "当前范围暂无来源。"}
              </p>
            )}
          </div>
          <Pager page={page} />
          <footer>
            <button
              className="text"
              disabled={!draft.length}
              onClick={() => setDraft([])}
            >
              恢复全部
            </button>
            <button
              className="primary"
              onClick={() => {
                onChange(draft.length ? JSON.stringify(draft) : "");
                close();
              }}
            >
              应用
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
