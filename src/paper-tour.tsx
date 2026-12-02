import {
  Context,
  Form,
  useUI,
  type Data,
  type Edge,
  type RecordItem,
  type UI,
} from "./base";
import {
  Detail,
  editFields,
  Importer,
  Library,
  LinkRecord,
  quickFields,
} from "./records";
import { Report } from "./documents";
import { Graph } from "./analysis";
import type { TourStep } from "./tour-steps";

export const paperTourTitle = "论文录入与关联教程";
type Scene =
  | "start"
  | "import"
  | "bilingual"
  | "library"
  | "detail"
  | "edit"
  | "quick"
  | "link"
  | "graph"
  | "report";
type Point = [target: string, title: string, text: string];

export function buildPaperTour(enabled: UI["enabled"]) {
  const steps: TourStep[] = [];
  function add(group: string, scene: Scene, ...points: Point[]) {
    const route = { page: "paper", sub: scene };
    for (const [target, title, text] of points)
      steps.push({
        group,
        route,
        target,
        title,
        text,
      });
  }
  const entry = "选择与导入 PDF";
  add(entry, "start", [
    "@导入论文",
    "从本地 PDF 开始",
    "正式录入时从这里打开导入窗口。本教程用一篇虚构论文演示；点「下一步」跟随高亮区域，完成后回到你的论文库。",
  ]);
  add(
    entry,
    "import",
    [
      "@选择 PDF",
      "选择文件",
      "选一份或多份本地 PDF。只有中文版也能录入，稍后在语言栏选择中文版即可。",
    ],
    [
      "@扫描目录",
      "批量扫描目录",
      "论文放在同一个文件夹时，可扫描目录生成候选清单。以后用「刷新已选目录」再次检查这个目录。",
    ],
    [
      '[data-import="include"]',
      "勾选本次要导入的文件",
      "核对文件名并勾选。批量导入时逐项确认，未勾选的文件留在本次清单之外。",
    ],
    [
      '[data-import="title"]',
      "按论文首页填写标题",
      "默认标题来自文件名。去掉下载编号、版本后缀，保留论文正式题名，方便以后检索和匹配。",
    ],
    [
      '[data-import="language"]',
      "标明这份 PDF 的语言",
      "英文原版选「英文原版」，中文译本选「中文版」。阅读位置和来源页码会与相应版本对应。",
    ],
    [
      '[data-import="venue"]',
      "确认会议或期刊",
      "按正式发表信息选择。尚未发表或列表里没有时可选「暂缺」；会议或期刊可在系统设置中补充。",
    ],
    [
      '[data-import="date"]',
      "填写正式发表日期",
      "有正式出版日期时再填。只知道预印本上线日期，可以先留空，稍后在档案的「预印本日期」填写。",
    ],
    [
      '[data-import="doi"]',
      "填写文献标识",
      "从原文或出版页面复制 DOI 或 arXiv 编号。文章暂时查不到标识时可留空，避免把下载文件名当作编号。",
    ],
    [
      "@确认导入",
      "确认保存",
      "检查勾选项、题名和语言后确认。软件校验 PDF 并将文件复制到当前工作空间，再到论文库打开这条记录。",
    ],
  );
  add("补充译本与查重", "bilingual", [
    '[data-import="match"]',
    "同一篇论文的两个版本",
    "示例中第二份文件是同一篇的中文译本。出现匹配提示时，选「补充 / 替换」已有论文，并核对语言；确为不同论文才选独立保存。",
  ]);
  const archive = "填写论文档案";
  add(archive, "library", [
    ".paper-tour-page .record-card",
    "打开论文档案",
    "在论文库按标题筛选，点击论文卡片进入档案。这里集中保存题录、阶段、阅读笔记和关联记录。",
  ]);
  add(
    archive,
    "detail",
    [
      "@管理语言版本",
      "两份文件的标题不同怎么办",
      "打开已有论文的「管理语言版本」，直接为这一篇补充 PDF。已有该语言时会替换对应文件，确认前检查版本。",
    ],
    [
      "@编辑档案",
      "补全书目信息",
      "导入时只需核对基本信息。打开「编辑档案」，可补充作者、来源和对方法的归纳。",
    ],
  );
  add(
    archive,
    "edit",
    [
      "#field-authors",
      "作者",
      "照论文首页按署名顺序填写，多位作者可用逗号分隔。示例中的姓名只用于演示。",
    ],
    [
      "#field-date",
      "正式发表日期",
      "填会议论文集或期刊标注的正式日期；工作论文可以暂缺。",
    ],
    [
      "#field-preprint",
      "预印本日期",
      "若还需要追溯预印本，单独填对应版本公开的日期，正式版和预印本可以分别记录。",
    ],
    [
      "#field-publication",
      "发表状态",
      "按已核实的情况写，例如「预印本」「已录用」或「已发表」。",
    ],
    [
      "#field-url",
      "原文链接",
      "粘贴出版社、会议或 arXiv 的论文页面地址，后续可用来核对版本与书目信息。",
    ],
    [
      "#field-method",
      "用一句话写核心方法",
      "写清方法依据什么作决定、采取什么动作。示例是「先检查证据是否覆盖子问题，缺少证据时再检索」。",
    ],
    [
      "#field-research",
      "研究内容与技术路线",
      "按问题、处理步骤、验证方式组织。比如先拆解问题，再检查证据覆盖，最后比较回答准确率与检索次数。填完点「保存」。",
    ],
  );
  const reading = "阅读与摘记";
  if (enabled("reader"))
    add(reading, "detail", [
      "@分屏阅读",
      "边读原文边记笔记",
      "从这里进入原文与笔记的分屏界面。中英文版本可分别定位；在阅读器里快速记录会带入当前版本和 PDF 页码。",
    ]);
  add(reading, "detail", [
    ".paper-tour-page .stages",
    "标记阅读进度",
    "按自己的阅读进度勾选阶段，例如读完方法部分后勾选「核心方法」。阅读笔记用于记录整篇的思路，可独立复用的观点适合拆成知识条目。",
  ]);
  if (enabled("knowledge")) {
    add(reading, "detail", [
      "@快速记录",
      "把一条发现存成知识",
      "在论文档案里也可以快速记录。下面用一个局限性示例，演示怎样保留原意和出处。",
    ]);
    add(
      reading,
      "quick",
      [
        "#field-kind",
        "选择记录类型",
        "先判断这条内容是研究问题、优点、局限性、创新点，还是自己的理解。也可以记录数据集、评价指标、标签或研究方向。",
      ],
      [
        "#field-title",
        "一次写清一条发现",
        "例如「首轮证据未覆盖全部子问题」。尽量保留作者的限定条件；自己的推断可选「个人理解」。",
      ],
      [
        "#field-sourcePage",
        "留下可回查的页码",
        "示例证据在英文 PDF 第 2 页，填「2」即可。如果只知道表号，可填「表 2」；要点击跳页，请填写实际 PDF 页码。保存后，这条知识自动归属当前论文。",
      ],
    );
  }
  const links = "建立和使用关联";
  add(links, "detail", [
    "@手动关联",
    "关联一条已有记录",
    "要把论文连到已有论文、方向、标签、知识或资源时，点「手动关联」。已经从本篇快速记录的知识会自动归属，无需重复关联。",
  ]);
  add(
    links,
    "link",
    [
      '[aria-label="关联类型"][role="combobox"]',
      "先选对关联类型",
      "研究方向用来汇集同一主题的论文，标签适合跨主题筛选。还可选优点、局限性、数据集或指标等类型来缩小候选范围。",
    ],
    [
      '[aria-label="目标记录"][role="combobox"]',
      "搜索并选择目标",
      "示例选择「研究方向 / 自适应检索」。输入名称筛选，按类型核对同名条目；找不到时先创建目标记录，再回来关联。",
    ],
    [
      ".paper-tour-page footer .primary",
      "保存这条关系",
      "核对两端是当前论文和所选记录后保存。同一研究方向、标签或资源可复用于多篇论文，方便后续比较。",
    ],
  );
  add(links, "detail", [
    ".paper-tour-page .relation-groups",
    "按类型检查关联结果",
    "关联记录按类型分组，右侧标明每条是什么。点名称打开对方的档案；普通关联可以「解除」，两端的原始记录都会保留。",
  ]);
  if (enabled("reader") && enabled("knowledge"))
    add(links, "detail", [
      ".paper-tour-page .source-reference",
      "从知识回到证据",
      "点击「《论文名》第 2 页」可直接回到示例证据所在的语言版本和页码。复核原意时优先查看这条出处。",
    ]);
  if (enabled("experiment"))
    add(links, "detail", [
      "@新建实验",
      "把实验放回所属论文",
      "从这里新建实验，先区分「作者原始结果」和「个人论文复现」。记录数据集、指标、方法和使用条件，便于对照。",
    ]);
  if (enabled("graph"))
    add("复用已录入的材料", "graph", [
      ".paper-tour-page .graphcanvas",
      "在知识图谱查看关系",
      "在「知识图谱」点刚录入的知识节点，右侧会显示类型标签，例如红色「局限性」、紫色「创新点」和绿色「优点」。有来源页码时可回看论文。在「论文共同点」按类型筛选，可单独核对同类表述。",
    ]);
  add("复用已录入的材料", "detail", [
    "@报告",
    "从论文生成报告",
    "在论文档案点「报告」，这篇论文会成为报告来源。",
  ]);
  add(
    "复用已录入的材料",
    "report",
    [
      ".paper-tour-page .printarea h1",
      "核对报告预览",
      "检查基础档案、知识与资源、原文出处和笔记是否齐全。可以先调整来源与章节，再核对预览。",
    ],
    [
      "@导出 PDF",
      "导出后继续使用",
      "正式使用时点这里将报告保存为 PDF。点「完成」返回自己的论文库，即可开始导入。",
    ],
  );
  return steps;
}

function example(
  id: string,
  type: string,
  title: string,
  data: Data = {},
): RecordItem {
  return {
    id,
    type,
    title,
    data,
    created: "2025-03-01",
    updated: "2025-03-01",
    deleted: null,
  };
}
const venue = example("tutorial-venue", "venue", "示例会议");
const paper = example(
  "tutorial-paper",
  "paper",
  "证据覆盖与检索时机（教学示例）",
  {
    files: { en: "tutorial-en", zh: "tutorial-zh" },
    venue: venue.id,
    authors: "林川，许宁",
    date: "2025-03-01",
    preprint: "2024-11-10",
    publication: "已发表（教学示例）",
    url: "https://example.org/paper",
    method: "先检查证据是否覆盖子问题，缺少证据时再检索。",
    research: "拆解问题 → 检查证据覆盖 → 比较回答准确率与检索次数。",
    stages: ["摘要引言", "核心方法", "实验结果"].map((title, i) => ({
      id: String(i),
      title,
      done: i === 0,
    })),
  },
);
const direction = example("tutorial-direction", "direction", "自适应检索");
const issue = example(
  "tutorial-issue",
  "knowledge",
  "首轮证据未覆盖全部子问题",
  { kind: "局限性", sourcePage: "2", sourceLang: "en" },
);
const tag = example("tutorial-tag", "tag", "检索预算");
const rows = [paper, venue, direction, issue, tag];
const relations: Edge[] = [
  { a: issue.id, b: paper.id, kind: "归属", reason: "从论文快速记录" },
  { a: paper.id, b: direction.id, kind: "关联", reason: "手动关联" },
  { a: paper.id, b: tag.id, kind: "标签", reason: "手动关联" },
];
const noop = () => {};
export function PaperTutorial({ scene }: { scene: string }) {
  const live = useUI();
  const records = scene === "import" ? [venue] : rows;
  const ui: UI = {
    ...live,
    rows: records,
    s: {
      ...live.s,
      root: "paper-tutorial",
      records,
      relations: scene === "import" ? [] : relations,
      settings: {},
    },
    r: {
      page: scene === "report" ? "report" : "paper",
      id: scene === "report" ? paper.id : undefined,
    },
    act: async () => undefined,
    go: noop,
    back: noop,
    refresh: async () => {},
    ask: async () => null,
  };
  let content;
  if (scene === "import" || scene === "bilingual") {
    const second = scene === "bilingual",
      token = "tutorial-file";
    content = (
      <Importer
        key={scene}
        close={noop}
        example={{
          candidate: {
            token,
            title: second
              ? "证据覆盖（中文译本）.pdf"
              : "evidence-coverage.pdf",
            folder: "示例论文",
            matches: second ? [paper] : [],
          },
          values: {
            selected: true,
            title: paper.title,
            lang: second ? "zh" : "en",
            venue: venue.id,
            date: "2025-03-01",
            doi: "",
            target: second ? paper.id : "",
          },
        }}
      />
    );
  } else if (scene === "edit" || scene === "quick") {
    const fields =
      scene === "edit"
        ? editFields(ui, paper)
        : quickFields(2).map((f) =>
            f.k === "title" ? { ...f, value: issue.title } : f,
          );
    content = (
      <Form
        key={scene}
        title={scene === "edit" ? "编辑论文库" : "快速记录"}
        fields={fields}
        submit="保存"
        finish={noop}
      />
    );
  } else if (scene === "link")
    content = <LinkRecord r={paper} exampleTarget={direction} close={noop} />;
  else if (scene === "detail") content = <Detail r={paper} />;
  else if (scene === "graph") content = <Graph previewMode="综合图谱" />;
  else if (scene === "report") content = <Report />;
  else content = <Library type="paper" />;
  return (
    <Context.Provider value={ui}>
      <div className="paper-tour-page">{content}</div>
    </Context.Provider>
  );
}
