const { DatabaseSync } = require("node:sqlite");
const { scheduleError } = require("./task-schedule.mjs");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");

const types = [
  "paper",
  "idea",
  "experiment",
  "knowledge",
  "category",
  "direction",
  "tag",
  "dataset",
  "metric",
  "task",
  "study",
  "snapshot",
  "venue",
];
const features = {
  paper: [],
  reader: ["paper"],
  knowledge: ["paper"],
  quickrecord: ["reader", "knowledge"],
  idea: [],
  experiment: [],
  notebook: ["experiment"],
  dataset: [],
  metric: [],
  graph: [],
  task: [],
  reminder: ["task"],
  statistics: ["task"],
  study: [],
  discovery: [],
};
const ownerTypes = { knowledge: ["paper"], experiment: ["paper", "idea"] };
const stageNames = ["摘要引言", "相关工作", "核心方法", "实验结果", "论文总结"];
const id = () => randomUUID();
const now = () => new Date().toISOString();
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (msg) => {
  throw new Error(msg);
};
const nameOf = (value) =>
  typeof value === "string" && value.trim() && value.length <= 1000
    ? value.trim()
    : fail("请输入有效名称（最多 1000 字）。");
const featureFor = (type) =>
  ({ snapshot: "graph", category: "knowledge", direction: "knowledge" })[
    type
  ] || type;
const hasFileKey = (key) =>
  typeof key === "string" &&
  /^[a-f0-9]{64}\.(pdf|ipynb|png|jpg|webp|txt|log)$/.test(key);
const unpack = (row) => row && { ...row, data: JSON.parse(row.data) };
const datasetTypes = require("./dataset-types.json");
function checkData(type, data) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    JSON.stringify(data).length > 48 * 1024 * 1024
  )
    fail("记录格式或大小超出范围。");
  if (type === "dataset" && data.datasetKind != null && ![...datasetTypes.qa, datasetTypes.fallback].includes(data.datasetKind))
    fail("请选择有效的数据集类型。");
  if (
    type === "study" &&
    (!Number.isFinite(data.minutes) ||
      data.minutes < 0 ||
      data.minutes > 1440 ||
      !/^\d{4}-\d\d-\d\d$/.test(data.date))
  )
    fail("请输入有效日期和 0–1440 分钟的学习时长。");
  if (
    type === "task" &&
    (!data.start || !data.end || !(new Date(data.end) > new Date(data.start)))
  )
    fail("计划结束时间必须晚于开始时间。");
  if (
    type === "experiment" &&
    !["作者原始结果", "个人论文复现", "个人想法实验"].includes(data.source)
  )
    fail("请选择实验来源。");
  if (
    type === "paper" &&
    !(data.extraction?.论文档案?.标题 && data.files && !Array.isArray(data.files) &&
      typeof data.files === "object" && Object.keys(data.files).length === 0) &&
    (!data.files ||
      !["en", "zh"].some(
        (k) => hasFileKey(data.files[k]) && data.files[k].endsWith(".pdf"),
      ))
  )
    fail("请至少添加一个 PDF。");
}
class Store {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(path.join(root, "attachments"), { recursive: true });
    this.db = new DatabaseSync(path.join(root, "research.sqlite"));
    const version = this.db.prepare("PRAGMA user_version").get().user_version;
    if (version > 1) {
      this.db.close();
      fail("工作空间来自更新版本，请升级应用后重试。");
    }
    this.db
      .exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;
      BEGIN;
      CREATE TABLE IF NOT EXISTS entities(id TEXT PRIMARY KEY,type TEXT NOT NULL,title TEXT NOT NULL,data TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,deleted TEXT);
      CREATE TABLE IF NOT EXISTS revisions(seq INTEGER PRIMARY KEY,id TEXT NOT NULL REFERENCES entities ON DELETE CASCADE,title TEXT NOT NULL,data TEXT NOT NULL,at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS relations(a TEXT REFERENCES entities ON DELETE CASCADE,b TEXT REFERENCES entities ON DELETE CASCADE,kind TEXT NOT NULL,reason TEXT NOT NULL,PRIMARY KEY(a,b,kind),CHECK(a<>b));
      CREATE TABLE IF NOT EXISTS relation_citations(a TEXT NOT NULL,b TEXT NOT NULL,kind TEXT NOT NULL,lang TEXT NOT NULL,location TEXT NOT NULL,PRIMARY KEY(a,b,kind,lang,location), FOREIGN KEY(a,b,kind) REFERENCES relations(a,b,kind) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS positions(paper TEXT REFERENCES entities ON DELETE CASCADE,lang TEXT,pos TEXT NOT NULL,PRIMARY KEY(paper,lang));
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS dismissed(pair TEXT PRIMARY KEY);
      CREATE INDEX IF NOT EXISTS by_type ON entities(type,deleted);
      PRAGMA user_version=1; COMMIT;`);
    if (!this.setting("discoveryDefaultApplied"))
      this.transaction(() => {
        if (this.setting("discoveryDefaultApplied")) return;
        const disabled = new Set(this.setting("disabled") || []);
        disabled.add("discovery");
        this.set("disabled", [...disabled]);
        this.set("discoveryDefaultApplied", true);
      });
    if (!this.setting("initialized"))
      this.transaction(() => {
        for (const venue of "ACL EMNLP NAACL EACL COLING AAAI IJCAI NeurIPS ICML ICLR SIGIR CIKM WSDM KDD".split(
          " ",
        ))
          this.insert("venue", venue, {});
        this.set("initialized", true);
      });
  }
  transaction(fn) {
    if (this.db.isTransaction) return fn();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      return value;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  setting(key) {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key=?")
      .get(key);
    return row ? JSON.parse(row.value) : null;
  }
  set(key, value) {
    this.db
      .prepare("INSERT OR REPLACE INTO settings VALUES(?,?)")
      .run(key, JSON.stringify(value));
  }
  enabled(type) {
    return !(this.setting("disabled") || []).includes(featureFor(type));
  }
  require(type) {
    if (!this.enabled(type)) fail("此功能已停用，请在设置中启用。");
  }
  record(key, includeDeleted = false) {
    const rec = unpack(
      this.db.prepare("SELECT * FROM entities WHERE id=?").get(key),
    );
    if (!rec || (rec.deleted && !includeDeleted)) fail("记录已删除或不存在。");
    return rec;
  }
  active(key) {
    const rec = this.record(key);
    this.require(rec.type);
    return rec;
  }
  state() {
    const records = this.db
      .prepare("SELECT * FROM entities ORDER BY updated DESC,rowid DESC")
      .all()
      .map(unpack)
      .filter((r) => this.enabled(r.type));
    const ids = new Set(records.filter((r) => !r.deleted).map((r) => r.id));
    const citations = new Map();
    for (const c of this.db.prepare("SELECT * FROM relation_citations").all()) {
      const key = JSON.stringify([c.a, c.b, c.kind]);
      if (!citations.has(key)) citations.set(key, []);
      citations.get(key).push({ lang: c.lang, location: c.location });
    }
    return {
      records,
      relations: this.db
        .prepare("SELECT * FROM relations")
        .all()
        .filter((r) => ids.has(r.a) && ids.has(r.b))
        .map((r) => {
          const refs = citations.get(JSON.stringify([r.a, r.b, r.kind]));
          return refs ? { ...r, citations: refs } : r;
        }),
      settings: Object.fromEntries(
        this.db
          .prepare("SELECT * FROM settings")
          .all()
          .map((r) => [r.key, JSON.parse(r.value)]),
      ),
      dismissed: this.db
        .prepare("SELECT pair FROM dismissed")
        .all()
        .map((r) => r.pair),
      root: this.root,
      features,
    };
  }
  insert(type, title, data) {
    if (type === "task") this.checkSlot(data);
    const key = id(),
      at = now();
    this.db
      .prepare("INSERT INTO entities VALUES(?,?,?,?,?,?,NULL)")
      .run(key, type, nameOf(title), JSON.stringify(data), at, at);
    this.revision(key);
    return key;
  }
  checkSlot(data, ignoreId) {
    const tasks = this.db.prepare("SELECT id,title,data FROM entities WHERE type='task' AND deleted IS NULL").all().map(unpack);
    const error = scheduleError(tasks, data, ignoreId);
    if (error) fail(error);
  }
  revision(key) {
    this.db
      .prepare(
        "INSERT INTO revisions(id,title,data,at) SELECT id,title,data,? FROM entities WHERE id=?",
      )
      .run(now(), key);
  }
  create({ type, title, data = {}, owner }) {
    if (!types.includes(type)) fail("不支持的记录类型。");
    this.require(type);
    checkData(type, data);
    if (type === "dataset" && data.datasetKind == null)
      data = { ...data, datasetKind: datasetTypes.fallback };
    if (ownerTypes[type]) {
      const parent = this.active(owner || "");
      if (
        !ownerTypes[type].includes(parent.type) ||
        (type === "experiment" &&
          parent.type !== (data.source === "个人想法实验" ? "idea" : "paper"))
      )
        fail("请选择与来源相符的所属对象。");
    }
    if (type === "task" && data.target) this.active(data.target);
    return this.transaction(() => {
      const key = this.insert(type, title, data);
      if (owner)
        this.link({ a: key, b: owner, kind: "归属", reason: "创建时指定" });
      return key;
    });
  }
  update({ key, title, patch = {}, snapshot = true }) {
    return this.transaction(() => {
      const rec = this.active(key);
      const data = { ...rec.data, ...patch };
      if (rec.type === "experiment" && rec.data.source !== data.source)
        fail("实验记录的来源不可改变。");
      checkData(rec.type, data);
      if (rec.type === "task" && data.target && data.target !== rec.data.target)
        this.active(data.target);
      const nextTitle = nameOf(title ?? rec.title);
      if (nextTitle === rec.title && JSON.stringify(data) === JSON.stringify(rec.data))
        return key;
      if (rec.type === "task" && (rec.data.start !== data.start || rec.data.end !== data.end))
        this.checkSlot(data, key);
      if (!snapshot) {
        const previous = this.db
          .prepare(
            "SELECT at FROM revisions WHERE id=? ORDER BY seq DESC LIMIT 1",
          )
          .get(key);
        if (Date.now() - Date.parse(previous.at) > 60000) this.revision(key);
      }
      this.db
        .prepare("UPDATE entities SET title=?,data=?,updated=? WHERE id=?")
        .run(nextTitle, JSON.stringify(data), now(), key);
      if (snapshot) this.revision(key);
      return key;
    });
  }
  result({ key, result }) {
    const r = this.active(key);
    if (r.type !== "experiment") fail("请选择实验。");
    return this.transaction(() => {
      for (const [field, type] of [
        ["datasetId", "dataset"],
        ["metricId", "metric"],
      ]) {
        if (!result[field]) continue;
        if (this.active(result[field]).type !== type)
          fail("结果引用类型不正确。");
        this.link({
          a: key,
          b: result[field],
          kind: "使用",
          reason: "结构化实验结果",
        });
      }
      this.update({
        key,
        patch: { results: [...(r.data.results || []), result] },
      });
    });
  }
  version({ key, title, index }) {
    const rec = this.active(key);
    if (rec.type !== "experiment") fail("请选择实验。");
    const { versions = [], ...current } = rec.data;
    const content = index === undefined ? current : versions[index]?.content;
    if (!content) fail("该实验版本不存在。");
    const next = { title: nameOf(title), date: now(), content };
    const restored = { ...content, versions: [...versions, next] };
    checkData("experiment", restored);
    return this.transaction(() => {
      this.revision(key);
      this.db
        .prepare("UPDATE entities SET data=?,updated=? WHERE id=?")
        .run(JSON.stringify(restored), now(), key);
      this.syncResultLinks(key, restored);
      this.revision(key);
      return key;
    });
  }
  syncResultLinks(key, data) {
    this.db
      .prepare("DELETE FROM relations WHERE a=? AND reason='结构化实验结果'")
      .run(key);
    const insert = this.db.prepare(
      "INSERT OR IGNORE INTO relations VALUES(?,?, '使用','结构化实验结果')",
    );
    for (const result of data.results || [])
      for (const id of [result.datasetId, result.metricId])
        if (id && this.db.prepare("SELECT id FROM entities WHERE id=?").get(id))
          insert.run(key, id);
  }
  mergeTag({ key, target }) {
    if (
      key === target ||
      this.active(key).type !== "tag" ||
      this.active(target).type !== "tag"
    )
      fail("请选择两个不同的标签。");
    return this.transaction(() => {
      for (const e of this.db
        .prepare("SELECT * FROM relations WHERE a=? OR b=?")
        .all(key, key)) {
        const a = e.a === key ? target : e.a,
          b = e.b === key ? target : e.b;
        if (a !== b) {
          this.db
            .prepare("INSERT OR IGNORE INTO relations VALUES(?,?,?,?)")
            .run(a, b, e.kind, e.reason);
          this.db
            .prepare(
              "INSERT OR IGNORE INTO relation_citations SELECT ?,?,kind,lang,location FROM relation_citations WHERE a=? AND b=? AND kind=?",
            )
            .run(a, b, e.a, e.b, e.kind);
        }
      }
      this.trash(key);
    });
  }
  history(key) {
    this.active(key);
    return this.db
      .prepare(
        "SELECT seq,title,at FROM revisions WHERE id=? ORDER BY seq DESC",
      )
      .all(key);
  }
  restoreRevision({ key, seq }) {
    const current = this.active(key);
    const r = this.db
      .prepare("SELECT * FROM revisions WHERE seq=? AND id=?")
      .get(seq, key);
    if (!r) fail("版本不存在。");
    if (current.type === "experiment")
      r.data = JSON.stringify({
        ...JSON.parse(r.data),
        versions: current.data.versions || [],
      });
    this.transaction(() => {
      if (current.type === "task") {
        const restored = JSON.parse(r.data);
        if (current.data.start !== restored.start || current.data.end !== restored.end) this.checkSlot(restored, key);
      }
      this.revision(key);
      this.db
        .prepare("UPDATE entities SET title=?,data=?,updated=? WHERE id=?")
        .run(r.title, r.data, now(), key);
      if (this.record(key).type === "experiment")
        this.syncResultLinks(key, JSON.parse(r.data));
      this.revision(key);
    });
  }
  trash(key) {
    this.active(key);
    this.db.prepare("UPDATE entities SET deleted=? WHERE id=?").run(now(), key);
  }
  untrash(key) {
    this.transaction(() => {
      const rec = this.record(key, true);
      this.require(rec.type);
      if (rec.deleted && rec.type === "task") this.checkSlot(rec.data, key);
      this.db.prepare("UPDATE entities SET deleted=NULL WHERE id=?").run(key);
    });
  }
  purge(key) {
    if (!this.record(key, true).deleted) fail("只能清除回收站中的记录。");
    if (
      this.db
        .prepare("SELECT 1 FROM relations WHERE b=? AND kind='归属' LIMIT 1")
        .get(key)
    )
      fail("仍有从属记录，请先处理后再彻底删除。");
    this.db.prepare("DELETE FROM entities WHERE id=?").run(key);
  }
  setEvidence({ question, source, kind, reason = "" }) {
    const q = this.active(question), item = this.active(source);
    const kinds = ["支持证据", "相反或受限", "待验证"];
    if (q.type !== "knowledge" || q.data.kind !== "研究问题" || question === source)
      fail("请选择研究问题及另一条来源记录。");
    if (!kinds.includes(kind) || !["paper", "knowledge", "experiment", "idea", "dataset", "metric"].includes(item.type))
      fail("无效的证据分类或来源。");
    if (typeof reason !== "string" || reason.length > 600) fail("判断说明最多 600 字。");
    return this.transaction(() => {
      this.db.prepare("DELETE FROM relations WHERE a=? AND b=? AND kind IN (?,?,?)").run(question, source, ...kinds);
      this.db.prepare("INSERT INTO relations(a,b,kind,reason) VALUES(?,?,?,?)").run(question, source, kind, reason.trim());
    });
  }
  link({ a, b, kind = "关联", reason = "手动关联", citation }) {
    const source = this.active(a);
    this.active(b);
    if (a === b) fail("不能关联自身。");
    if (!["归属", "关联", "分类", "标签", "使用", "成果"].includes(kind))
      fail("未知关系类型。");
    return this.transaction(() => {
      this.db
        .prepare("INSERT OR IGNORE INTO relations VALUES(?,?,?,?)")
        .run(a, b, kind, String(reason).slice(0, 600));
      if (citation) {
        if (
          source.type !== "paper" ||
          !["en", "zh"].includes(citation.lang) ||
          (!source.data.files?.[citation.lang] && !source.data.extraction) ||
          typeof citation.location !== "string" ||
          !citation.location.trim()
        )
          fail("请选择有效的论文来源和位置。");
        this.db
          .prepare("INSERT OR IGNORE INTO relation_citations VALUES(?,?,?,?,?)")
          .run(a, b, kind, citation.lang, citation.location.trim());
      }
    });
  }
  unlink({ a, b, kind }) {
    this.active(a);
    this.active(b);
    if (kind === "归属") fail("创建时的实验或知识来源需保留。");
    this.db
      .prepare("DELETE FROM relations WHERE a=? AND b=? AND kind=?")
      .run(a, b, kind);
  }
  dismiss({ a, b }) {
    this.active(a);
    this.active(b);
    this.db
      .prepare("INSERT OR IGNORE INTO dismissed VALUES(?)")
      .run([a, b].sort().join("|"));
  }
  position({ key, lang, pos }) {
    this.require("reader");
    const rec = this.active(key);
    if (!["en", "zh"].includes(lang) || !rec.data.files?.[lang])
      fail("语言版本不存在。");
    if (pos) {
      this.db
        .prepare("INSERT OR REPLACE INTO positions VALUES(?,?,?)")
        .run(key, lang, JSON.stringify(pos));
    }
    const r = this.db
      .prepare("SELECT pos FROM positions WHERE paper=? AND lang=?")
      .get(key, lang);
    return r ? JSON.parse(r.pos) : null;
  }
  put(bytes, ext) {
    const key = hash(bytes) + "." + ext;
    if (!hasFileKey(key)) fail("不支持的附件格式。");
    const dest = this.file(key);
    if (!fs.existsSync(dest)) {
      const tmp = dest + "." + id() + ".tmp";
      fs.writeFileSync(tmp, bytes);
      fs.renameSync(tmp, dest);
    }
    return key;
  }
  file(key) {
    if (!hasFileKey(key)) fail("无效附件标识。");
    return path.join(this.root, "attachments", key);
  }
  importPaper({
    bytes,
    title,
    lang = "en",
    existing,
    venue,
    date,
    folder,
    doi,
  }) {
    this.require("paper");
    if (
      !["en", "zh"].includes(lang) ||
      !bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))
    )
      fail("请选择可识别的 PDF 文件。");
    const file = this.put(bytes, "pdf");
    if (existing) {
      const r = this.active(existing);
      if (r.type !== "paper") fail("请选择论文。");
      const result = this.update({
        key: existing,
        patch: { files: { ...r.data.files, [lang]: file } },
      });
      if (r.data.files[lang] !== file)
        this.db
          .prepare("DELETE FROM positions WHERE paper=? AND lang=?")
          .run(existing, lang);
      return result;
    }
    return this.create({
      type: "paper",
      title,
      data: {
        files: { [lang]: file },
        venue: venue || "",
        doi: doi || "",
        date: date || "",
        folder: folder || "",
        stages: stageNames.map((title) => ({ id: id(), title, done: false })),
      },
    });
  }
  primary({ key, start, end, title, color }) {
    this.require("task");
    if (!key) {
      this.set("primary", null);
      return;
    }
    const rec = this.active(key);
    if (rec.type !== "paper") fail("请选择论文。");
    const old = this.db
      .prepare(
        "SELECT id FROM entities WHERE type='task' AND deleted IS NULL AND json_extract(data,'$.primaryPaper')=?",
      )
      .get(key);
    const task =
      old?.id ||
      this.create({
        type: "task",
        title: title || rec.title,
        data: {
          primaryPaper: key,
          target: key,
          condition: "整篇阅读",
          ...(color && {color}),
          start,
          end,
        },
      });
    this.set("primary", task);
    return task;
  }
  toggle({ feature, enable, apply }) {
    if (!(feature in features)) fail("未知功能。");
    const disabled = new Set(this.setting("disabled") || []),
      affected = new Set();
    const visit = (f) => {
      if (affected.has(f)) return;
      affected.add(f);
      for (const next of enable
        ? features[f]
        : Object.keys(features).filter((k) => features[k].includes(f)))
        if (enable ? disabled.has(next) : !disabled.has(next)) visit(next);
    };
    visit(feature);
    if (apply) {
      for (const f of affected) enable ? disabled.delete(f) : disabled.add(f);
      this.set("disabled", [...disabled]);
    }
    return [...affected];
  }
  close() {
    this.db.close();
  }
}
module.exports = { Store, hash, hasFileKey, features, stageNames };
