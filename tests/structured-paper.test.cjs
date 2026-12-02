const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { parseExtraction, structuredPaper } = require("../electron/structured-paper.cjs");
const { Store } = require("../electron/store.cjs");

function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "structured-paper-"));
  const store = new Store(root);
  t.after(() => { store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return store;
}
const source = { 文件名: "paper.pdf", 语言版本: "英文原版", PDF页码: 3, 图表编号: "表 2" };
const sample = {
  论文档案: { 标题: "测试论文", 作者: ["甲", "乙"], 会议或期刊: "ACL", 文献标识: { DOI: "10.0000/demo" } },
  研究内容: { 一句话摘要: "比较两个方法", 核心方法: "阈值判断", 技术路线: ["验证"] },
  知识条目: [{ 类型: "局限性", 名称或原始表述: "仅限英文", 出处: source }],
  数据集: [{ 名称: "问答集", 样本量: 20, 出处: source }], 评价指标: [{ 名称: "准确率", 优化方向: "越高越好" }],
  实验结果: [{ 方法: "基线", 数据集: "问答集", 指标: "准确率", 原文数值: 0, 单位: "%", 出处: source }],
  建议关联: [{ 目标类型: "标签", 目标名称: "检索" }, { 目标类型: "论文", 目标名称: "未知论文" }], 待核实: ["附录待补"],
};
test("JSON 语法、模板路径、空值和非法页码", () => {
  assert.throws(() => parseExtraction('{\n"x": }'), /JSON 格式错误/);
  for (const [doc, err] of [[[], /最外层/], [{}, /论文档案.标题/], [{论文档案:{作者:1}}, /论文档案.作者/],
    [{知识条目:[{出处:{PDF页码:0}}]}, /知识条目\[0\].出处.PDF页码/], [{论文档案:{别的字段:2}}, /不是模板字段/]]) {
    assert.throws(() => parseExtraction(JSON.stringify(doc)), err);
  }
  assert.deepEqual(parseExtraction(JSON.stringify(sample)), sample);
});
test("预览和重复录入无副作用，归属、证据、资源、实验和后补 PDF", t => {
  const s = workspace(t), text = JSON.stringify(sample);
  const states = () => s.state().records;
  const before = states().length;
  const preview = structuredPaper(s, { text });
  assert.equal(states().length, before);
  assert.equal(preview.resources.find(r => r.name === "ACL").reused, true);
  assert.equal(preview.resources.find(r => r.name === "问答集").reused, false);
  assert.deepEqual(preview.suggestions.map(x => x.available), [true, false]);
  const { paperId } = structuredPaper(s, { text, save: true, confirmSuggestions: true });
  assert.deepEqual(s.record(paperId).data.extraction, sample);
  assert.equal(s.record(paperId).data.authors, "甲、乙");
  assert.deepEqual(s.record(paperId).data.files, {});
  const knowledge = states().find(r => r.type === "knowledge");
  assert.equal(knowledge.data.sourcePage, "3，表 2");
  assert(s.state().relations.some(e => e.a === knowledge.id && e.b === paperId && e.kind === "归属"));
  assert(s.state().relations.some(e => e.a === paperId && e.kind === "使用" && e.citations[0]?.lang === "en"));
  const experiment = states().find(r => r.type === "experiment");
  assert.equal(experiment.data.results[0].value, "0");
  assert.equal(states().filter(r => r.type === "dataset").length, 1);
  assert.equal(s.state().relations.filter(e => e.a === experiment.id && e.kind === "使用").length, 2);
  assert.equal(states().filter(r => r.type === "tag").length, 1);
  const count = states().length;
  assert.throws(() => structuredPaper(s, { text, save: true }), /已经结构化录入/);
  assert.equal(states().length, count);
  s.importPaper({ existing: paperId, lang: "en", bytes: Buffer.from("%PDF-1.4") });
  assert(s.record(paperId).data.files.en.endsWith(".pdf"));
});
test("失败回滚，复用已有论文和数据集，建议关联须确认", t => {
  const s = workspace(t), text = JSON.stringify(sample);
  const p = s.importPaper({ title: "测试论文", bytes: Buffer.from("%PDF-1.4") });
  s.update({ key:p, patch:{ authors:"手工填写" } });
  s.create({ type:"dataset", title:"问答集" });
  s.set("disabled", ["experiment"]);
  const before = s.state();
  assert.throws(() => structuredPaper(s, { text, save:true }), /停用/);
  assert.deepEqual(s.state(), before);
  s.set("disabled", []);
  assert.equal(structuredPaper(s, { text, save:true }).paperId, p);
  assert(s.record(p).data.files.en);
  assert.equal(s.record(p).data.authors, "手工填写");
  assert.equal(s.state().records.filter(r => r.type === "tag").length, 0);
  assert.equal(s.state().records.filter(r => r.type === "dataset").length, 1);
});
test("数据集可带问答类型录入，省略类型时使用普通数据集", t => {
  const s = workspace(t);
  const doc = {论文档案:{标题:"分类验证"},数据集:[{名称:"两跳集",类型:"多跳问答"},{名称:"排序集"}]};
  structuredPaper(s,{text:JSON.stringify(doc),save:true});
  const datasets=s.state().records.filter(r=>r.type==="dataset");
  assert.equal(datasets.find(r=>r.title==="两跳集").data.datasetKind,"多跳问答");
  assert.equal(datasets.find(r=>r.title==="排序集").data.datasetKind,"普通数据集");
  doc.数据集[0].类型="其他值";
  assert.throws(()=>parseExtraction(JSON.stringify(doc)),/数据集.*类型/);
});
