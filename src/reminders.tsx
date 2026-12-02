import { reminderTime } from "./reminder-time";
import { Paged } from "./pagination";
import { useEffect, useRef, useState } from "react";
import { api, Modal, RecordItem, dateStr, done, useUI } from "./base";
export function Reminders() {
  const u = useUI(),
    [alerts, show] = useState<RecordItem[]>([]),
    busy = useRef(false),
    settings = u.s.settings;
  useEffect(() => {
    if (!u.enabled("reminder")) {
      show([]);
      return;
    }
    const check = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const now = new Date(),
          day = dateStr(now),
          clock = now.toTimeString().slice(0, 5),
          pending = u.rows.filter(
            (r) =>
              r.type === "task" &&
              !done(r, u.rows, u.s.relations) &&
              (!r.data.target || u.rows.some((x) => x.id === r.data.target)),
          ),
          issued: Record<string, string> = settings.notified || {};
        const due: RecordItem[] = [],
          marks: Record<string, string> = {};
        const snooze = settings.snoozeUntil;
        for (const t of pending) {
          const end = new Date(t.data.end).getTime(),
            start = new Date(t.data.start).getTime(),
            daily = clock === (settings.reminderTime || "18:00"),
            hasDaily =
              settings.remindersOn &&
              t.data.start.slice(0, 10) <= day &&
              t.data.end.slice(0, 10) >= day,
            overdue = settings.overdueNotice && end < now.getTime(),
            main = t.id === settings.primary && settings.primaryNotice;
          let key = "";
          if (
            t.data.advance !== undefined &&
            t.data.advance !== "" &&
            now.getTime() >=
              reminderTime(
                t.data.start,
                Number(t.data.advance),
                t.data.advanceUnit,
              ) &&
            now.getTime() <= start + 60000
          )
            key = "start-" + t.data.start;
          if (
            main &&
            now.getTime() >=
              end - Number(settings.primaryNotice.minutes || 0) * 60000 &&
            now.getTime() <= end + 60000
          )
            key = "primary-" + t.data.end;
          if (daily && (hasDaily || overdue)) key = day;
          if (
            snooze?.ids?.includes(t.id) &&
            now.getTime() >= snooze.at &&
            (hasDaily ||
              overdue ||
              main ||
              (t.data.advance !== undefined && t.data.advance !== ""))
          )
            key = "snooze-" + snooze.at;
          if (key && issued[t.id] !== key) {
            due.push(t);
            marks[t.id] = key;
          }
        }
        if (due.length) {
          await api.pref({ key: "notified", value: { ...issued, ...marks } });
          if (snooze && now.getTime() >= snooze.at)
            await api.pref({ key: "snoozeUntil", value: null });
          show(due);
          await api.notify(
            "有 " + due.length + " 项待完成计划：" + due[0].title,
          );
          await u.refresh();
        }
      } finally {
        busy.current = false;
      }
    };
    check();
    const timer = setInterval(check, 20000);
    return () => clearInterval(timer);
  }, [u.s]);
  const visible = alerts.filter((a) =>
    u.rows.some((r) => r.id === a.id && !done(r, u.rows, u.s.relations)),
  );
  if (!visible.length || !u.enabled("reminder")) return null;
  return (
    <Modal title="科研计划提醒" close={() => show([])}>
      <Paged>
        {visible.map((r) => (
          <p key={r.id}>
            {r.title}　{r.data.end.replace("T", " ")}
          </p>
        ))}
      </Paged>
      <footer>
        <button
          onClick={async () => {
            await u.act("pref", {
              key: "snoozeUntil",
              value: { ids: visible.map((r) => r.id), at: Date.now() + 600000 },
            });
            show([]);
          }}
        >
          10 分钟后提醒
        </button>
        <button
          className="primary"
          onClick={() => {
            show([]);
            u.go({ page: "task", q: visible[0].data.start.slice(0, 10) });
          }}
        >
          查看计划
        </button>
      </footer>
    </Modal>
  );
}
