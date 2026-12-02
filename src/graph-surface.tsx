import { useEffect, useRef, type ReactNode } from "react";

export function useChartZoom(
  wheelZoom: boolean,
  hasDrawing: boolean,
  fitWidth: boolean,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const scale = useRef(1);

  useEffect(() => {
    if (!hasDrawing) return;
    const pane = viewport.current!;
    const content = drawing.current!;
    const resize = () => {
      content.style.width = scale.current === 1 ? "" : pane.clientWidth + "px";
    };
    const observer = fitWidth ? new ResizeObserver(resize) : null;
    observer?.observe(pane);
    function wheel(event: WheelEvent) {
      if (!wheelZoom || !event.deltaY) return;
      event.preventDefault();
      const before = scale.current;
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? pane.clientHeight
            : 1;
      scale.current = Math.min(
        3,
        Math.max(0.5, before * Math.exp(-event.deltaY * unit * 0.0015)),
      );
      if (before === scale.current) return;
      const rect = content.getBoundingClientRect();
      const x = event.clientX - rect.left,
        y = event.clientY - rect.top;
      const ratio = scale.current / before;
      const left = pane.scrollLeft + x * (ratio - 1),
        top = pane.scrollTop + y * (ratio - 1);
      if (fitWidth) resize();
      content.style.zoom = String(scale.current);
      pane.scrollTo(left, top);
    }
    if (wheelZoom) pane.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer?.disconnect();
      pane.removeEventListener("wheel", wheel);
    };
  }, [hasDrawing, fitWidth, wheelZoom]);

  return { viewport, drawing, scale };
}

export function GraphSurface({
  nativeGraph,
  wheelZoom,
  children,
}: {
  nativeGraph: boolean;
  wheelZoom: boolean;
  children: ReactNode;
}) {
  const { viewport, drawing } = useChartZoom(wheelZoom, !nativeGraph, true);
  if (nativeGraph) return <>{children}</>;
  return (
    <div className="graph-chart-scroll" ref={viewport}>
      <div ref={drawing}>{children}</div>
    </div>
  );
}
