import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { TourStep } from "./tour-steps";

function locate(target: string) {
  const candidates = target.startsWith("@")
    ? [...document.querySelectorAll<HTMLElement>("main.content button")].filter(
        (el) => el.textContent?.trim() === target.slice(1),
      )
    : [...document.querySelectorAll<HTMLElement>(target)];
  return candidates.find(
    (el) => el.getClientRects().length && el.offsetWidth && el.offsetHeight,
  );
}

// Keep the opening inside every scroll pane that clips the highlighted control.
function visibleOpening(target: HTMLElement) {
  const rect = target.getBoundingClientRect();
  const padding = 5; // Include the target's outline and its offset.
  let left = rect.left - padding,
    top = rect.top - padding;
  let right = rect.right + padding,
    bottom = rect.bottom + padding;
  for (
    let parent = target.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    if (style.overflowX === "visible" && style.overflowY === "visible")
      continue;
    const box = parent.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, box.left + parent.clientLeft);
      right = Math.min(
        right,
        box.left + parent.clientLeft + parent.clientWidth,
      );
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, box.top + parent.clientTop);
      bottom = Math.min(
        bottom,
        box.top + parent.clientTop + parent.clientHeight,
      );
    }
  }
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
    rx:
      (parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0) + padding,
  };
}

export function Tour({
  label,
  steps,
  index,
  move,
  close,
}: {
  label: string;
  steps: TourStep[];
  index: number;
  move: (index: number) => void;
  close: () => void;
}) {
  const current = steps[index],
    next = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "missing">(
    "loading",
  );
  const [opening, setOpening] = useState<ReturnType<
    typeof visibleOpening
  > | null>(null);
  useLayoutEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    let target: HTMLElement | undefined;
    setPhase("loading");
    setOpening(null);
    let pending = 0;
    function measure() {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        setOpening(target?.isConnected ? visibleOpening(target) : null);
      });
    }
    const reveal = () =>
      target?.scrollIntoView({
        block: label === "使用向导" ? "nearest" : "center",
        inline: "nearest",
        behavior: "instant",
      });
    const resize = new ResizeObserver(() => {
      reveal();
      measure();
    });
    const area = document.querySelector("main.content")!;
    function find() {
      if (target?.isConnected && target.getClientRects().length) {
        measure();
        return;
      }
      target?.classList.remove("tour-target");
      target = locate(current.target);
      if (!target) {
        setOpening(null);
        return;
      }
      target.classList.add("tour-target");
      reveal();
      setOpening(visibleOpening(target));
      resize.observe(target);
      resize.observe(area);
      setPhase("ready");
    }
    const frame = requestAnimationFrame(find);
    const updates = new MutationObserver(find);
    updates.observe(area, { subtree: true, childList: true });
    document.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    const timeout = setTimeout(() => {
      if (!target) setPhase("missing");
    }, 4000);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      document.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      clearTimeout(timeout);
      updates.disconnect();
      resize.disconnect();
      target?.classList.remove("tour-target");
    };
  }, [current]);
  const nextGroup = steps.findIndex(
    (s, i) => i > index && s.group !== current.group,
  );
  return (
    <>
      <svg className="tour-shade" aria-hidden="true" focusable="false">
        <defs>
          <mask
            id="tour-spotlight-mask"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="100%"
            height="100%"
          >
            <rect width="100%" height="100%" fill="white" />
            {opening && <rect {...opening} fill="black" />}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="#191b20"
          fillOpacity=".62"
          mask="url(#tour-spotlight-mask)"
        />
      </svg>
      <section aria-label={label} className="tour-dock" data-phase={phase}>
        <div className="tour-copy" aria-live="polite" aria-atomic="true">
          <div className="tour-caption">
            <span>{label}</span>
            <span>
              {index + 1} / {steps.length}
            </span>
            {current.group !== current.title && <span>{current.group}</span>}
          </div>
          <h2>{current.title}</h2>
          <p>
            {phase === "ready"
              ? current.text
              : phase === "missing"
                ? "此项在当前页面暂时不可用，可以继续下一步。"
                : "正在定位此项…"}
          </p>
        </div>
        <div className="tour-controls">
          {nextGroup >= 0 && (
            <button className="text" onClick={() => move(nextGroup)}>
              下一栏目
            </button>
          )}
          <button disabled={!index} onClick={() => move(index - 1)}>
            <ChevronLeft size={15} />
            上一步
          </button>
          <button
            className="primary"
            ref={next}
            onClick={() => move(index + 1)}
          >
            {index === steps.length - 1 ? "完成" : "下一步"}
            <ChevronRight size={15} />
          </button>
          <button onClick={close} title="退出向导（Esc）" aria-label="退出向导">
            <X size={16} />
          </button>
        </div>
      </section>
    </>
  );
}
