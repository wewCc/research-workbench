import {
  Children,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { PAGE_SIZE, Pager, usePage } from "./pagination";

type Props = {
  children?: ReactNode;
  options?: (string | [string, string])[];
  value?: string | number | string[];
  defaultValue?: string;
  multiple?: boolean;
  free?: boolean;
  id?: string;
  label?: string;
  title?: string;
  "aria-label"?: string;
  placeholder?: string;
  autoFocus?: boolean;
  required?: boolean;
  onPick: (value: string) => void;
};

// Multiple-choice callers toggle the picked key in their own selected array.
export function Choice(p: Props) {
  const items = p.options
    ? p.options.map((v) => (typeof v === "string" ? [v, v] : v))
    : Children.toArray(p.children).flatMap((v) => {
        if (
          !isValidElement<{ value?: string | number; children: ReactNode }>(v)
        )
          return [];
        const label = Children.toArray(v.props.children).join("");
        return [[String(v.props.value ?? label), label]];
      });
  const [local, setLocal] = useState(p.defaultValue ?? "");
  const value = p.value ?? local;
  const selected = Array.isArray(value) ? value : [String(value)];
  const label = p.multiple
    ? selected.length
      ? "已选 " + selected.length + " 项"
      : ""
    : (items.find(([k]) => k === String(value))?.[1] ?? "");
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("");
  const [active, highlight] = useState(-1);
  const input = useRef<HTMLInputElement>(null),
    host = useRef<HTMLDivElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const filter = (p.free ? String(value) : query).trim().toLocaleLowerCase();
  const filtered = items.filter(([, text]) =>
    text.toLocaleLowerCase().includes(filter),
  );
  const page = usePage(filtered.length, filter + String(open));
  const visible = filtered.slice(page.start, page.start + PAGE_SIZE);
  const [style, position] = useState<React.CSSProperties>({});
  useLayoutEffect(() => {
    input.current?.setCustomValidity(
      p.required && !selected.some(Boolean) ? "请选择一项" : "",
    );
  }, [p.required, value]);
  useLayoutEffect(() => {
    if (!open || !host.current) return;
    const place = () => {
      const r = host.current!.getBoundingClientRect(),
        gap = 6;
      const below = window.innerHeight - r.bottom - 12,
        above = r.top - 12;
      const up =
        below < Math.min(360, visible.length * 38 + 65) && above > below;
      const width = Math.min(Math.max(220, r.width), window.innerWidth - 20);
      position({
        width,
        left: Math.min(Math.max(10, r.left), window.innerWidth - width - 10),
        maxHeight: Math.max(80, up ? above : below),
        ...(up
          ? { bottom: window.innerHeight - r.top + gap }
          : { top: r.bottom + gap }),
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(host.current);
    const scroll = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) place();
    };
    const dismiss = (e: Event) => {
      if (
        !host.current?.contains(e.target as Node) &&
        !panel.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", scroll, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [open, visible.length]);
  useLayoutEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(id + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open, id, page.index]);
  function show() {
    setQuery("");
    highlight(-1);
    setOpen(true);
  }
  function pick(key: string) {
    if (p.value === undefined) setLocal(key);
    if (!p.multiple) setOpen(false);
    input.current?.focus();
    p.onPick(key);
  }
  return (
    <div className="choice" ref={host} title={p.title}>
      <input
        role="combobox"
        autoComplete="off"
        ref={input}
        id={p.id}
        autoFocus={p.autoFocus}
        aria-label={p["aria-label"] || p.label || p.title}
        aria-required={p.required}
        aria-autocomplete="list"
        aria-controls={id}
        aria-expanded={open}
        aria-activedescendant={
          open && visible[active] ? id + "-" + active : undefined
        }
        placeholder={
          open ? p.placeholder || "输入关键词筛选" : p.placeholder || "请选择"
        }
        value={p.free ? String(value) : open ? query : label}
        onClick={() => {
          if (!open) show();
        }}
        onChange={(e) => {
          setOpen(true);
          highlight(-1);
          if (p.free) p.onPick(e.target.value);
          else setQuery(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
            return;
          }
          if (e.key === "Tab") {
            setOpen(false);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) show();
            highlight(
              Math.max(
                0,
                Math.min(
                  visible.length - 1,
                  active + (e.key === "ArrowDown" ? 1 : -1),
                ),
              ),
            );
          } else if (open && ["PageDown", "PageUp"].includes(e.key)) {
            e.preventDefault();
            page.change(
              Math.min(
                page.pages - 1,
                Math.max(0, page.index + (e.key === "PageDown" ? 1 : -1)),
              ),
            );
            highlight(0);
          } else if (open && e.key === "Enter") {
            if (visible[active] || !p.free) {
              e.preventDefault();
              const row = visible[active] || visible[0];
              if (row) pick(row[0]);
            } else setOpen(false);
          }
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        className="choice-arrow"
        aria-label="展开或收起选项"
        onClick={() => {
          input.current?.focus();
          if (open) setOpen(false);
          else show();
        }}
      >
        <ChevronDown size={15} />
      </button>
      {open &&
        createPortal(
          <div
            className="choice-menu"
            style={style}
            ref={panel}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div
              role="listbox"
              id={id}
              aria-label={p.label || p["aria-label"] || "选项"}
              aria-multiselectable={p.multiple}
              className="choice-options"
            >
              {visible.map(([key, text], i) => (
                <button
                  key={key}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  title={text}
                  id={id + "-" + i}
                  aria-selected={selected.includes(key)}
                  className={active === i ? "active" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    pick(key);
                  }}
                >
                  <span>{text}</span>
                  {selected.includes(key) && <Check size={15} />}
                </button>
              ))}
              {!visible.length && (
                <div className="choice-empty">
                  {p.free ? "可直接检索输入的关键词" : "没有匹配选项"}
                </div>
              )}
            </div>
            {p.multiple && (
              <small className="choice-count">已选 {selected.length} 项</small>
            )}
            <Pager page={page} />
          </div>,
          document.fullscreenElement ||
            document.querySelector(".shell") ||
            host.current!.closest("[data-theme]") ||
            document.body,
        )}
    </div>
  );
}
