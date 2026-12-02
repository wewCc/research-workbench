export const reminderUnits = ["分钟", "小时", "天", "周", "月"];

// Older tasks stored only the advance amount, in minutes.
export function reminderTime(start: string, amount: number, unit = "分钟") {
  const date = new Date(start);
  if (unit === "月") {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() - amount);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  } else if (unit === "天" || unit === "周") {
    date.setDate(date.getDate() - amount * (unit === "周" ? 7 : 1));
  } else {
    date.setTime(date.getTime() - amount * (unit === "小时" ? 3600000 : 60000));
  }
  return date.getTime();
}
