const template = require("./extraction-template.json");
const datasetTypes = require("./dataset-types.json");
const { stageNames } = require("./store.cjs");
const { randomUUID } = require("node:crypto");

const knowledgeKinds = ["研究问题", "创新点", "优点", "局限性", "缺点", "改进方向", "个人理解"];
const required = {
  文件版本: ["文件名"], 主要发现: ["表述"], 知识条目: ["类型", "名称或原始表述"],
  数据集: ["名称"], 评价指标: ["名称"], 实验结果: ["方法", "指标"],
  建议关联: ["目标类型", "目标名称"],
};
function fail(message) { throw new Error(message); }
function validate(value, model, path, field) {
  if (Array.isArray(model)) {
    if (!Array.isArray(value)) fail(path + " 应为数组。");
    if (value.length > 1000) fail(path + " 超过单篇录入上限（1000 项）。");
    for (const [i, item] of value.entries()) {
      const at = path + "[" + i + "]";
      if (!model.length) {
        if (typeof item !== "string" || !item.trim()) fail(at + " 应为非空文本。");
        continue;
      }
      validate(item, model[0], at, field);
      for (const key of required[field] || []) {
        if (!item[key]?.trim()) fail(at + "." + key + " 不能为空。没有此类条目时请填写 []。");
      }
      if (field === "知识条目" && !knowledgeKinds.includes(item.类型.trim()))
        fail(at + ".类型 可选：" + knowledgeKinds.join("、") + "。");
      if (field === "数据集" && item.类型 != null && ![...datasetTypes.qa, datasetTypes.fallback].includes(item.类型))
        fail(at + ".类型 可选：" + [...datasetTypes.qa, datasetTypes.fallback].join("、") + "，未知可填 null。");
    }
  } else if (model !== null) {
    if (value === null && ["出处", "文献标识"].includes(field)) return;
    if (!value || typeof value !== "object" || Array.isArray(value)) fail((path || "最外层") + " 应为 JSON 对象。");
    for (const [key, item] of Object.entries(value)) {
      const at = path ? path + "." + key : key;
      if (!Object.hasOwn(model, key)) fail(at + " 不是模板字段，请核对键名。");
      validate(item, model[key], at, key);
    }
  } else if (value !== null) {
    if (field === "PDF页码") {
      if (!/^\d+$/.test(String(value)) || !["string", "number"].includes(typeof value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1)
        fail(path + " 应为从 1 开始的整数，未知时填 null。");
    } else if (typeof value !== "string" && !(["原文数值", "样本量"].includes(field) && Number.isFinite(value))) {
      fail(path + " 应为文本或 null。");
    }
    if (["标题", "名称", "名称或原始表述", "指标", "数据集", "会议或期刊", "目标名称"].includes(field) && value.length > 1000)
      fail(path + " 最多 1000 字。");
  }
}
function parseExtraction(text) {
  if (typeof text !== "string" || !text.trim()) fail("请粘贴一篇论文的 JSON 对象。");
  if (text.length > 2 * 1024 * 1024) fail("单篇 JSON 超过 2 MB，请缩短原文摘录。");
  let doc;
  try { doc = JSON.parse(text); }
  catch (error) {
    const position = /position (\d+)/i.exec(error.message);
    const offset = position ? Number(position[1]) : /end|unterminated/i.test(error.message) ? text.length : undefined;
    const lines = offset === undefined ? undefined : text.slice(0, offset).split("\n");
    const where = lines ? `（第 ${lines.length} 行，第 ${lines.at(-1).length + 1} 列）` : "";
    fail("JSON 格式错误" + where + "。请粘贴完整对象，检查双引号、逗号和括号，并移除 Markdown 代码围栏。");
  }
  validate(doc, template, "", "");
  if (!doc.论文档案?.标题?.trim()) fail("论文档案.标题 不能为空。");
  return doc;
}
const joined = (...items) => items.filter(v => v !== null && v !== undefined && v !== "").join(" · ");
const location = s => [s?.PDF页码, s?.图表编号].filter(Boolean).join("，");
const normalize = s => String(s || "").trim().normalize("NFKC").toLowerCase();
const identifier = s => normalize(s).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*|arxiv:\s*)/i, "");
function language(s) {
  if (/^(?:en|英文(?:原版)?|英语|english)$/i.test(s || "")) return "en";
  if (/^(?:zh|中文(?:版|译本)?|汉语|chinese)$/i.test(s || "")) return "zh";
  return "";
}

function structuredPaper(store, { text, save = false, confirmSuggestions = false }) {
  const doc = parseExtraction(text);
  function run() {
    store.require("paper");
    const meta = doc.论文档案, title = meta.标题.trim(), research = doc.研究内容 || {};
    const catalog = store.db.prepare(`SELECT id,type,title,
      json_extract(data,'$.kind') AS kind, json_extract(data,'$.doi') AS doi,
      json_extract(data,'$.extraction.论文档案.文献标识.arXiv编号') AS arxiv
      FROM entities WHERE deleted IS NULL`).all();
    const byName = new Map();
    const nameKey = (type, name) => type + ":" + normalize(name);
    function index(record) {
      const key = nameKey(record.type, record.title);
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(record);
    }
    catalog.forEach(index);
    const ids = [meta.文献标识?.DOI, meta.文献标识?.arXiv编号].map(identifier).filter(Boolean);
    const matches = catalog.filter(r => r.type === "paper" && (normalize(r.title) === normalize(title) ||
      (ids.length && [r.doi, r.arxiv].some(value => value && ids.includes(identifier(value))))));
    if (matches.length > 1) fail("题名或文献标识匹配到多篇论文，请核对现有档案。");
    const old = matches.length ? store.active(matches[0].id) : undefined;
    if (old?.data.extraction) fail("这篇论文已经结构化录入过了，请打开现有档案查看或编辑。");
    if (old?.data.doi && ids.length && !ids.includes(identifier(old.data.doi))) fail("已有同名论文的文献标识不同，请先核对。");

    const resources = new Map(), suggestions = [];
    const add = (type, name, data, owner) => {
      store.require(type);
      const id = save ? store.create({ type, title: name, data, owner }) : randomUUID();
      index({ id, type, title: name, kind: data.kind });
      return id;
    };
    const find = (type, name) => byName.get(nameKey(type, name)) || [];
    function resource(type, name, data = {}) {
      if (!name?.trim()) return;
      store.require(type);
      const hits = find(type, name);
      if (hits.length > 1) fail("存在多个同名记录「" + name + "」，请先核对。");
      const id = hits[0]?.id || add(type, name.trim(), data);
      if (!resources.has(id)) resources.set(id, { type, name, reused: hits.length > 0 });
      return id;
    }
    const data = {
      authors: meta.作者?.join("、"), keywords: meta.关键词?.join("、"), venue: resource("venue", meta.会议或期刊),
      publication: meta.发表状态, date: meta.正式发表日期, preprint: meta.预印本日期,
      doi: meta.文献标识?.DOI || meta.文献标识?.arXiv编号, url: meta.原文链接,
      method: research.核心方法, research: [research.一句话摘要, research.研究问题,
        ...(research.技术路线 || []), ...(research.主要发现 || []).map(f => joined(f.表述, f.适用条件, location(f.出处)))].filter(Boolean).join("\n"),
    };
    const patch = Object.fromEntries(Object.entries(data).filter(([k, v]) => v && !old?.data[k]));
    patch.extraction = doc;
    const paper = old?.id || add("paper", title, { ...patch, files: {}, stages: stageNames.map(title => ({ id: randomUUID(), title, done: false })) });
    if (save && old) store.update({ key: paper, patch });
    function link(target, kind, reason, source) {
      if (!save || !target) return;
      const lang = language(source?.语言版本), pos = location(source);
      const citation = lang && pos ? { lang, location: pos } : undefined;
      store.link({ a: paper, b: target, kind, reason, citation });
    }
    for (const k of doc.知识条目 || []) {
      add("knowledge", k.名称或原始表述.trim(), { kind: k.类型.trim(), sourcePage: location(k.出处),
        sourceLang: language(k.出处?.语言版本), description: k.出处?.原文短句 || "" }, paper);
    }
    for (const d of doc.数据集 || []) {
      const id = resource("dataset", d.名称, { datasetKind: d.类型 ?? datasetTypes.fallback, alias: d.别名?.join("、"), description: joined(d.说明, d.划分, d.样本量 != null && d.样本量 !== "" ? "样本量 " + d.样本量 : "") });
      link(id, "使用", "论文数据集", d.出处);
    }
    for (const m of doc.评价指标 || []) {
      const id = resource("metric", m.名称, { alias: m.简称, unit: m.单位与范围, direction: m.优化方向, description: m.计算口径 });
      link(id, "使用", "论文评价指标", m.出处);
    }
    const results = (doc.实验结果 || []).map(r => ({
      method: r.方法, datasetId: resource("dataset", r.数据集), metricId: resource("metric", r.指标),
      value: r.原文数值 == null ? "" : String(r.原文数值), protocol: joined(r.评测条件, r.划分, r.单位, r.对照方法 && "对照：" + r.对照方法),
      sourcePage: location(r.出处),
    }));
    if (results.length) {
      const experiment = { source: "作者原始结果", status: "完成", results };
      const id = add("experiment", (title.slice(0, 980) + " · 作者原始结果"), experiment, paper);
      if (save) store.syncResultLinks(id, experiment);
    }
    const types = { 研究方向: "direction", 标签: "tag", 分类: "category", 论文: "paper", 科研知识: "knowledge",
      科研想法: "idea", 实验记录: "experiment", 数据集: "dataset", 评价指标: "metric" };
    for (const s of doc.建议关联 || []) {
      const label = s.目标类型.trim(), name = s.目标名称.trim(), subtype = knowledgeKinds.includes(label);
      const type = subtype ? "knowledge" : Object.hasOwn(types, label) ? types[label] : undefined;
      const hits = find(type, name).filter(r => r.id !== paper && (!subtype || r.kind === label));
      const canCreate = !hits.length && ["direction", "category", "tag"].includes(type);
      const available = (hits.length === 1 || canCreate) && store.enabled(type);
      suggestions.push({ label, name, reason: s.理由, available, status: available ? (canCreate ? "新建并关联" : "关联已有记录") : "待手动核对" });
      if (save && confirmSuggestions && available) link(hits[0]?.id || resource(type, name), ({ tag: "标签", category: "分类" })[type] || "关联", s.理由 || "已确认的建议关联", s.出处);
    }
    return { title, existing: Boolean(old), paperId: save ? paper : undefined, knowledge: doc.知识条目?.length || 0,
      resultCount: results.length, resources: [...resources.values()], suggestions, pending: doc.待核实 || [] };
  }
  return save ? store.transaction(run) : run();
}
module.exports = { parseExtraction, structuredPaper };
