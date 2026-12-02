function day(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function intervalsByDay(segments) {
  const days = new Map();
  for (const [from, to] of segments) {
    let cursor = from;
    while (cursor < to) {
      const d = new Date(cursor),
        next = new Date(d);
      next.setHours(24, 0, 0, 0);
      const end = Math.min(to, next.getTime()),
        date = day(d);
      if (!days.has(date)) days.set(date, []);
      days.get(date).push([cursor, end]);
      cursor = end;
    }
  }
  return days;
}
function timer(store, { action, title }, at = Date.now()) {
  store.require("study");
  return store.transaction(() => {
    let t = store.setting("timer");
    if (action === "start") {
      if (t) throw Error("已有计时，请继续或结束当前记录。");
      t = { title: String(title || "科研学习"), segments: [], started: at };
    } else {
      if (!t) throw Error("没有正在进行的计时。");
      if (action === "resume") {
        if (t.started) throw Error("当前已在计时。");
        t.started = at;
      } else if (action === "pause" || action === "finish") {
        if (t.started) {
          if (at < t.started) throw Error("系统时间发生变化，请检查后再试。");
          t.segments.push([t.started, at]);
          t.started = null;
        }
        if (action === "finish") {
          for (const [date, segments] of intervalsByDay(t.segments)) {
            const ms = segments.reduce((a, [start, end]) => a + end - start, 0);
            store.insert("study", t.title, {
              date,
              minutes: Math.round(ms / 600) / 100,
              segments,
            });
          }
          t = null;
        }
      } else throw Error("未知计时操作。");
    }
    store.set("timer", t);
    return t;
  });
}
module.exports = { timer, intervalsByDay };
