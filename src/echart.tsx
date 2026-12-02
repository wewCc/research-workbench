import { useLayoutEffect, useRef } from "react";
import { init, use, type EChartsType } from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { PlotProps } from "./plot";

use([BarChart, LineChart, GridComponent, TooltipComponent, SVGRenderer]);

export default function EChart({ option, label, height, onItem }: PlotProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<EChartsType | null>(null);
  useLayoutEffect(() => {
    const el = host.current!;
    const shell = el.closest(".shell")!;
    const theme = () => (shell.classList.contains("dark") ? "dark" : "default");
    const chart = init(el, theme(), { renderer: "svg" });
    instance.current = chart;
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(el);
    const watchTheme = new MutationObserver(() => chart.setTheme(theme()));
    watchTheme.observe(shell, { attributes: true, attributeFilter: ["class"] });
    return () => {
      watchTheme.disconnect();
      resize.disconnect();
      chart.dispose();
      instance.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    instance.current?.setOption(
      {
        backgroundColor: "transparent",
        animation: false,
        textStyle: { fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif' },
        ...option,
      },
      { notMerge: true },
    );
  }, [option]);
  useLayoutEffect(() => {
    const chart = instance.current;
    if (!chart || !onItem) return;
    const click = (event: {
      componentType?: string;
      name?: string;
      value?: unknown;
    }) => {
      const name = event.componentType === "yAxis" ? event.value : event.name;
      if (typeof name === "string") onItem(name);
    };
    chart.on("click", click);
    return () => {
      chart.off("click", click);
    };
  }, [onItem]);
  return (
    <div
      className="workbench-plot"
      ref={host}
      role="img"
      aria-label={label}
      style={{ height }}
    />
  );
}
