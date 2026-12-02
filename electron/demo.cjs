const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { Store } = require("./store.cjs");
const { recompute } = require("./progress.cjs");

const marker = "retrieval-workbench-v1";
const demoName = "演示工作空间";
const materials = path.join(__dirname, "demo-materials");
function note(heading, text) {
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: heading }],
      },
      { type: "paragraph", content: [{ type: "text", text }] },
    ],
  };
}
function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function seed(s) {
  const create = (type, title, data = {}, owner) =>
    s.create({ type, title, data, owner });
  const relate = (a, b, kind, reason) => s.link({ a, b, kind, reason });
  const direction = create("direction", "自适应检索", {
    description: "在证据质量与检索成本之间做取舍。",
  });
  const category = create("category", "证据覆盖不足", {
    keywords: "证据缺口,支持句",
  });
  const tag = create("tag", "检索预算");
  const dataset = create("dataset", "问答小样本集", {
    description: "虚构的 20 道问答题，用于展示实验记录和双向引用。",
  });
  const accuracy = create("metric", "答案准确率", {
    unit: "%",
    direction: "越高越好",
    description: "答对题数除以评测题数。",
  });
  const calls = create("metric", "平均检索次数", {
    unit: "次 / 题",
    direction: "越低越好",
  });
  const limitations = [];
  let question;
  const papers = [
    [
      "budget",
      "把第二次检索留给难题",
      "记录首轮检索留下的证据缺口。",
      "首轮证据不能覆盖全部子问题",
      2,
    ],
    [
      "evidence",
      "从答案回到证据句",
      "逐条核对答案中的事实陈述与原文出处。",
      "答案中的部分事实缺少支持句",
      3,
    ],
    [
      "stopping",
      "何时停止多轮检索",
      "观察新增文段是否真正补上证据缺口。",
      "文段重复不能证明证据已经充分",
      1,
    ],
  ].map(([file, title, summary, issue, complete]) => {
    const p = s.importPaper({
      title,
      lang: "zh",
      folder: "演示阅读材料",
      bytes: fs.readFileSync(path.join(materials, file + ".pdf")),
    });
    s.update({
      key: p,
      patch: {
        research: summary,
        note: note("阅读摘记", summary),
        stages: s
          .record(p)
          .data.stages.map((v, i) => ({ ...v, done: i < complete })),
      },
    });
    relate(p, direction, "关联", "所属演示专题");
    relate(p, tag, "标签", "手动标注");
    const k = create(
      "knowledge",
      issue,
      { kind: "局限性", sourcePage: "第 2 页", description: summary },
      p,
    );
    if (file !== "stopping") relate(k, category, "分类", "演示中已确认的分类");
    limitations.push(k);
    if (file === "budget") {
      question = create("knowledge", "何时追加检索？", {
        kind: "研究问题", sourcePage: "第 2 页", sourceLang: "zh",
        description: "首轮证据没有覆盖全部子问题时，是否应追加一次检索？",
      }, p);
      relate(question, k, "关联", "这个问题来自首轮证据的覆盖缺口");
    }
    return p;
  });
  relate(papers[0], dataset, "使用", "示例对照评测");
  relate(papers[0], calls, "使用", "记录检索成本");
  const stages = [
    "初步想法",
    "想法细化",
    "想法落实",
    "预实验",
    "实验结果",
    "初步可行性判断",
  ].map((title, i) => ({ id: "stage-" + i, title, done: i < 3 }));
  const idea = create("idea", "用证据缺口决定是否追加检索", {
    description: "先核对答案中的事实是否都有出处，再决定是否发起下一轮检索。",
    status: "研究中",
    decision: "尚不确定",
    stages,
    stage_0: note("起点", "答案看似完整时，仍可能有事实缺乏支持句。"),
    decisions: [],
  });
  relate(idea, papers[0], "关联", "形成想法的阅读记录");
  const nb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {},
    cells: [
      {
        cell_type: "markdown",
        id: "heading",
        metadata: {},
        source: ["# 预算对照记录\n", "以下为示例数值，共 20 道题。"],
      },
      {
        cell_type: "code",
        id: "counts",
        metadata: {},
        execution_count: 1,
        source: [
          "questions = 20\n",
          "calls = [40, 26]\n",
          "print([n / questions for n in calls])",
        ],
        outputs: [
          { output_type: "stream", name: "stdout", text: ["[2.0, 1.3]\n"] },
        ],
      },
    ],
  };
  const attachment = {
    name: "检索预算对照.ipynb",
    key: s.put(Buffer.from(JSON.stringify(nb)), "ipynb"),
  };
  const exp = create(
    "experiment",
    "固定两轮与按需追加的对照",
    {
      source: "个人想法实验",
      status: "完成",
      split: "演示样本 20 题",
      attachments: [attachment],
      note: note(
        "结果记录",
        "本轮演示中，两组都答对 16 题。按需追加组共检索 26 次，固定两轮组共检索 40 次。",
      ),
    },
    idea,
  );
  for (const [method, n] of [
    ["固定两轮", "2.0"],
    ["按需追加", "1.3"],
  ]) {
    for (const [metricId, value] of [
      [calls, n],
      [accuracy, "80"],
    ])
      s.result({
        key: exp,
        result: {
          method,
          datasetId: dataset,
          metricId,
          value,
          protocol: "同一组 20 道演示题",
        },
      });
  }
  s.version({ key: exp, title: "V1 · 首轮演示记录" });
  s.setEvidence({question, source:exp, kind:"支持证据", reason:"演示样本中，两组均答对 16/20 题，按需追加共检索 26 次，固定两轮共 40 次。"});
  s.setEvidence({question, source:limitations[2], kind:"相反或受限", reason:"新增文段可能重复，检索次数本身不能说明缺口已经补全。"});
  s.setEvidence({question, source:idea, kind:"待验证", reason:"逐题核对支持句，检验首轮证据缺口能否预测追加检索的收益。"});
  relate(question, exp, "关联", "演示问题的对照实验");
  const today = day(0);
  s.primary({
    key: papers[0],
    title: "读完预算路由的对照方法",
    start: today + "T09:00",
    end: today + "T10:30",
  });
  create("task", "核对证据句的来源页码", {
    condition: "普通待办",
    done: true,
    start: today + "T11:00",
    end: today + "T11:30",
  });
  create("task", "整理两组检索次数", {
    condition: "实验状态",
    target: exp,
    expected: "完成",
    start: today + "T14:00",
    end: today + "T15:00",
  });
  create("task", "写下下一轮验证计划", {
    condition: "普通待办",
    start: day(1) + "T10:00",
    end: day(1) + "T11:00",
  });
  [35, 60, 45, 80, 50, 65, 30].forEach((minutes, i) =>
    create("study", i % 2 ? "证据核对与记录" : "论文阅读", {
      date: day(i - 6),
      minutes,
    }),
  );
  s.set("readerRecent", papers[1]);
  s.set("demoSeed", marker);
  recompute(s);
}
function prepareDemo(dir) {
  if (fs.existsSync(dir)) {
    const db = new DatabaseSync(path.join(dir, "research.sqlite"), {
      readOnly: true,
    });
    try {
      if (
        db.prepare("SELECT value FROM settings WHERE key='demoSeed'").get()
          ?.value !== JSON.stringify(marker)
      )
        throw Error("该目录已包含其他资料，无法作为演示工作空间。");
    } finally {
      db.close();
    }
    return dir;
  }
  const tmp = fs.mkdtempSync(path.join(path.dirname(dir), ".demo-"));
  try {
    const s = new Store(tmp);
    try {
      s.transaction(() => seed(s));
    } finally {
      s.close();
    }
    fs.renameSync(tmp, dir);
  } finally {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return dir;
}
module.exports = { prepareDemo, demoName };
if (require.main === module)
  console.log(prepareDemo(path.join(__dirname, "..", demoName)));
