// Adjacent tasks may share an endpoint. Completed tasks still occupy their scheduled time.
export function scheduleError(tasks, slot, ignoreId) {
  const start = Date.parse(slot.start), end = Date.parse(slot.end);
  if (!(end > start)) return "结束时间必须晚于开始时间。";
  const other = tasks.find(t => t.id !== ignoreId &&
    start < Date.parse(t.data.end) && Date.parse(t.data.start) < end);
  if (!other) return "";
  return `与「${other.title}」的计划时间重叠（${other.data.start.replace("T", " ")} 至 ${other.data.end.replace("T", " ")}），请选择其他时段。`;
}
