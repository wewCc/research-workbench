function satisfies(task, byId, owned) {
  const d = task.data;
  if (!d.condition || d.condition === "普通待办") return !!d.done;
  const p = byId.get(d.target);
  if (!p) return false;
  const stages = p.data.stages || [];
  switch (d.condition) {
    case "整篇阅读":
      return stages.length > 0 && stages.every((s) => s.done);
    case "指定阶段":
      return (
        !!d.stages?.length &&
        d.stages.every((id) => stages.some((s) => s.id === id && s.done))
      );
    case "想法阶段":
      return stages.some((s) => s.id === d.stage && s.done);
    case "实验状态":
      return p.data.status === d.expected;
    case "知识整理":
      return (owned.get(p.id) || []).some((k) => k.data.kind === d.expected);
    default:
      return false;
  }
}
function recompute(store) {
  if (!store.enabled("task")) return;
  const rows = store.db
    .prepare("SELECT id,type,data FROM entities WHERE deleted IS NULL")
    .all()
    .filter((r) => store.enabled(r.type))
    .map((r) => ({ ...r, data: JSON.parse(r.data) }));
  const byId = new Map(rows.map((r) => [r.id, r])),
    owned = new Map();
  for (const e of store.db
    .prepare("SELECT a,b FROM relations WHERE kind='归属'")
    .all()) {
    const k = byId.get(e.a);
    if (k?.type === "knowledge") {
      if (!owned.has(e.b)) owned.set(e.b, []);
      owned.get(e.b).push(k);
    }
  }
  const update = store.db.prepare("UPDATE entities SET data=? WHERE id=?");
  for (const task of rows.filter((r) => r.type === "task")) {
    const ok = satisfies(task, byId, owned);
    if (Boolean(task.data.completedAt) === ok) continue;
    task.data.completedAt = ok ? new Date().toISOString() : null;
    update.run(JSON.stringify(task.data), task.id);
  }
}
module.exports = { recompute, satisfies };
