const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { Store } = require("../electron/store.cjs"),
  { recompute } = require("../electron/progress.cjs"),
  { timer } = require("../electron/study.cjs"),
  { search } = require("../electron/search.cjs");
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "研序-domain-")),
    store = new Store(root);
  t.after(() => {
    store.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return store;
}
test("逐问题的证据判断可原子改类、撤销并保留归属和普通关联", t => {
  const s=setup(t), paper=s.importPaper({bytes:Buffer.from("%PDF-1.4"),title:"A"});
  const q=s.create({type:"knowledge",owner:paper,title:"问题",data:{kind:"研究问题"}});
  const other=s.create({type:"knowledge",owner:paper,title:"另一问题",data:{kind:"研究问题"}});
  const item=s.create({type:"idea",title:"尚待检验的想法"});
  const judge=(question,source,kind,reason="说明")=>s.setEvidence({question,source,kind,reason});
  s.link({a:q,b:item});
  judge(q,item,"待验证"); judge(other,item,"支持证据"); judge(q,item,"相反或受限","样本受限");
  assert.throws(()=>judge(q,item,"错误分类"));
  assert.throws(()=>judge(item,q,"待验证"));
  assert.throws(()=>judge(q,q,"支持证据"));
  assert.throws(()=>judge(q,item,"支持证据","字".repeat(601)));
  const edges=()=>s.state().relations;
  assert.deepEqual(edges().filter(e=>e.a===q && e.b===item).map(e=>e.kind).sort(),["关联","相反或受限"].sort());
  assert(edges().some(e=>e.reason==="样本受限"));
  s.unlink({a:q,b:item,kind:"相反或受限"});
  assert(edges().some(e=>e.a===q && e.b===item && e.kind==="关联"));
  assert(edges().some(e=>e.a===other && e.b===item && e.kind==="支持证据"));
  assert(edges().some(e=>e.a===q && e.b===paper && e.kind==="归属"));
});
test("阶段任务、主任务及撤回只取决于源阶段，保留完成时间", (t) => {
  const s = setup(t),
    p = s.importPaper({ bytes: Buffer.from("%PDF-1.4"), title: "A" }),
    st = s.record(p).data.stages,
    start = "2026-12-01T08:00",
    end = "2026-12-01T10:00",
    whole = s.primary({ key: p, start, end }),
    part = s.create({
      type: "task",
      title: "阶段",
      data: {
        target: p,
        stages: [st[0].id],
        condition: "指定阶段",
        start: end,
        end: "2026-12-01T11:00",
      },
    });
  function tick(stages) {
    s.update({ key: p, patch: { stages } });
    recompute(s);
  }
  tick(st.map((x, i) => ({ ...x, done: i === 0 })));
  assert(s.record(part).data.completedAt);
  assert(!s.record(whole).data.completedAt);
  tick(st.map((x) => ({ ...x, done: true })));
  assert(s.record(whole).data.completedAt);
  const stamp = s.record(whole).data.completedAt;
  recompute(s);
  assert.equal(s.record(whole).data.completedAt, stamp);
  tick([]);
  assert(!s.record(whole).data.completedAt);
  assert(!s.record(part).data.completedAt);
  const p2 = s.importPaper({ bytes: Buffer.from("%PDF-1.4"), title: "B" });
  s.primary({ key: p2, start: "2026-12-01T11:00", end: "2026-12-01T12:00" });
  assert.equal(s.primary({ key: p }), whole);
  assert.equal(s.record(whole).data.end, end);
});
test("日历时段互斥：跨午夜、首尾相接、主要任务和恢复", (t) => {
  const s = setup(t);
  const task = (title, start, end) => s.create({type:"task", title, data:{start,end}});
  const start = "2031-05-03T23:00", end = "2031-05-04T01:00";
  const id = task("夜间阅读", start, end);
  for (const [a,b] of [[start,end], ["2031-05-03T22:00","2031-05-04T02:00"], ["2031-05-04T00:10","2031-05-04T00:11"]])
    assert.throws(() => task("冲突",a,b), /夜间阅读/);
  const next = task("接续记录", end, "2031-05-04T02:00");
  assert.throws(() => s.update({key:next, patch:{start}}), /夜间阅读/);
  const paper = s.importPaper({bytes:Buffer.from("%PDF-1.4"),title:"A"});
  assert.throws(() => s.primary({key:paper,start,end}), /夜间阅读/);
  s.update({key:id, patch:{color:"#8059a3", done:true}});
  assert.equal(s.record(id).data.color, "#8059a3");
  assert.throws(() => task("冲突",start,end), /夜间阅读/);
  const previous = s.history(id)[0].seq;
  s.trash(id);
  const replacement = task("临时实验",start,end);
  assert.throws(() => s.untrash(id), /临时实验/);
  s.trash(replacement);
  s.untrash(id);
  s.update({key:id,patch:{start:"2031-05-03T08:00",end:"2031-05-03T09:00"}});
  s.untrash(replacement);
  assert.throws(() => s.restoreRevision({key:id, seq:previous}), /临时实验/);
  assert.equal(s.record(id).data.start, "2031-05-03T08:00");
});
test("双向结果、命名版本与标签合并", (t) => {
  const s = setup(t),
    idea = s.create({ type: "idea", title: "想法" }),
    experiment = s.create({
      type: "experiment",
      owner: idea,
      title: "预实验",
      data: { source: "个人想法实验" },
    }),
    metric = s.create({ type: "metric", title: "F1" }),
    ds = s.create({ type: "dataset", title: "数据集" });
  s.result({
    key: experiment,
    result: { value: "0", method: "方法 A", datasetId: ds, metricId: metric },
  });
  assert.equal(s.record(experiment).data.results[0].value, "0");
  assert(s.state().relations.some((e) => e.a === experiment && e.b === metric));
  assert.throws(() => s.result({ key: experiment, result: { metricId: ds } }));
  assert.equal(s.record(experiment).data.results.length, 1);
  s.version({ key: experiment, title: "V1" });
  s.update({ key: experiment, patch: { status: "失败" } });
  s.version({ key: experiment, title: "V2" });
  s.version({ key: experiment, title: "V1 恢复", index: 0 });
  assert.equal(s.record(experiment).data.status, undefined);
  assert.equal(s.record(experiment).data.versions.length, 3);
  assert.equal(s.record(experiment).data.versions[1].content.status, "失败");
  s.restoreRevision({ key: experiment, seq: s.history(experiment).at(-1).seq });
  assert.equal(s.record(experiment).data.versions.length, 3);
  assert(
    !s.state().relations.some((e) => e.a === experiment && e.b === metric),
  );
  const t1 = s.create({ type: "tag", title: "甲" }),
    t2 = s.create({ type: "tag", title: "乙" });
  s.link({ a: idea, b: t1, kind: "标签" });
  s.mergeTag({ key: t1, target: t2 });
  assert(s.record(t1, true).deleted);
  assert(s.state().relations.some((e) => e.a === idea && e.b === t2));
});
test("真实计时排除暂停，跨午夜分摊，手动 0 合法", (t) => {
  const s = setup(t),
    ms = (v) => new Date(v).getTime();
  timer(s, { action: "start", title: "阅读" }, ms("2026-12-01T23:50"));
  assert.throws(() => timer(s, { action: "start" }));
  timer(s, { action: "pause" }, ms("2026-12-02T00:05"));
  timer(s, { action: "resume" }, ms("2026-12-02T00:30"));
  timer(s, { action: "finish" }, ms("2026-12-02T00:40"));
  const logs = s.state().records.filter((r) => r.type === "study");
  assert.equal(logs.find((r) => r.data.date === "2026-12-01").data.minutes, 10);
  assert.equal(logs.find((r) => r.data.date === "2026-12-02").data.minutes, 15);
  assert(
    s.create({
      type: "study",
      title: "无学习",
      data: { date: "2026-12-02", minutes: 0 },
    }),
  );
});
test("中文短词与英文索引在修改、删除、恢复、停用后同步", (t) => {
  const s = setup(t),
    key = s.create({
      type: "idea",
      title: "短文本",
      data: {
        note: {
          type: "doc",
          content: [{ type: "text", text: "检索策略 Retrieval" }],
        },
      },
    });
  assert(search(s, "检索").some((x) => x.id === key));
  assert(search(s, "TRIEV").some((x) => x.id === key));
  s.update({ key, patch: { note: null } });
  assert.equal(search(s, "TRIEV").length, 0);
  s.trash(key);
  assert.equal(search(s, "短文本").length, 0);
  s.untrash(key);
  assert.equal(search(s, "短文本").length, 1);
  s.toggle({ feature: "idea", enable: false, apply: true });
  assert.equal(search(s, "短文本").length, 0);
});
test("移除和恢复不会把候选建议升级为正式关系", (t) => {
  const s = setup(t),
    p = s.importPaper({ title: "来源", bytes: Buffer.from("%PDF-1.4") }),
    k = s.create({ type: "knowledge", title: "局限", owner: p }),
    c = s.create({ type: "category", title: "分类" });
  s.dismiss({ a: k, b: c });
  assert(!s.state().relations.some((e) => e.b === c));
  s.link({ a: k, b: c, kind: "分类", reason: "手动归类" });
  assert(s.state().relations.some((e) => e.b === c));
  s.unlink({ a: k, b: c, kind: "分类" });
  assert.equal(s.record(k).title, "局限");
  s.trash(p);
  assert.throws(() => s.purge(p));
  s.untrash(p);
  assert(s.state().relations.some((e) => e.a === k && e.b === p));
});
test("任务提醒的分钟、小时、天、周与自然月计算兼容旧记录", async () => {
  const { reminderTime } = await import("../src/reminder-time.ts");
  const timestamp = (s) => new Date(s).getTime();
  const start = "2032-03-31T09:15";
  assert.equal(reminderTime(start, 0), timestamp(start));
  assert.equal(reminderTime(start, 15), timestamp("2032-03-31T09:00"));
  assert.equal(reminderTime(start, 10, "小时"), timestamp("2032-03-30T23:15"));
  assert.equal(reminderTime(start, 2, "天"), timestamp("2032-03-29T09:15"));
  assert.equal(reminderTime(start, 1, "周"), timestamp("2032-03-24T09:15"));
  assert.equal(reminderTime(start, 1, "月"), timestamp("2032-02-29T09:15"));
  assert.equal(
    reminderTime("2031-03-31T09:15", 1, "月"),
    timestamp("2031-02-28T09:15"),
  );
});
