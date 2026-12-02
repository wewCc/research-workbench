import type { Data, Field, RecordItem } from "./base";
import { scheduleError } from "../electron/task-schedule.mjs";

const palette: [string, string][] = [
  ["#327a68", "松绿"], ["#396faa", "湖蓝"], ["#8059a3", "紫藤"],
  ["#a65e27", "琥珀"], ["#ab5066", "玫红"], ["#427b89", "青灰"],
];
export function planColor(data: Data) {
  const defaults: Record<string, number> = { 整篇阅读: 1, 指定阶段: 1, 实验状态: 2, 想法阶段: 3, 知识整理: 5 };
  return /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : palette[defaults[data.condition] ?? 0][0];
}
export function colorField(data: Data): Field {
  return { k: "color", label: "计划颜色", type: "color", value: planColor(data), options: palette };
}
export function validatePlan(rows: RecordItem[], values: Data, old?: RecordItem) {
  if (old && old.data.start === values.start && old.data.end === values.end) return "";
  return scheduleError(rows.filter(r => r.type === "task" && !r.deleted), values, old?.id);
}
export function validatePrimary(rows: RecordItem[], key: string, values: Data) {
  // Selecting an existing primary task reuses its saved schedule.
  return rows.some(r => r.type === "task" && !r.deleted && r.data.primaryPaper === key)
    ? "" : validatePlan(rows, values);
}
