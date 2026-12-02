import { lazy, Suspense } from "react";
import type { EChartsOption } from "echarts";

export type PlotProps = {
  option: EChartsOption;
  label: string;
  height: number;
  onItem?: (name: string) => void;
};

const EChart = lazy(() => import("./echart"));
export function Plot(props: PlotProps) {
  return (
    <Suspense
      fallback={<div style={{ height: props.height }} aria-label="加载图表" />}
    >
      <EChart {...props} />
    </Suspense>
  );
}
