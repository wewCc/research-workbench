import { names, type Data, type Route, type UI } from "./base";

export type TourStep = {
  group: string;
  route: Route;
  target: string;
  title: string;
  text: string;
};
type Point = [target: string, title: string, text: string];

export function buildTour({ s, rows, enabled }: UI) {
  const steps: TourStep[] = [];
  let group = "",
    route: Route = { page: "home" };
  const add = (...points: Point[]) => {
    for (const [target, title, text] of points)
      steps.push({ group, route, target, title, text });
  };
  function start(page: string, intro: string) {
    group = names[page];
    route = { page };
    add(['[data-nav="' + page + '"]', group, intro]);
  }
  const first = (type: string) => rows.find((r) => r.type === type);
  const paper = first("paper");
  const activeTask = rows.find((r) => r.id === s.settings.primary);
  const primary = rows.find(
    (r) => r.id === activeTask?.data.target && r.type === "paper",
  );
  start("home", "从这里接着读论文、查看今天的计划，也能随手记下研究想法。");
  if (enabled("task") && enabled("paper")) {
    add([
      ".focuscard",
      "主要阅读任务",
      "这里集中显示当前主读论文、预计完成时间和阶段进度。",
    ]);
    const action = primary ? "继续阅读" : paper ? "选择论文" : "导入第一篇论文";
    add([
      ".focusaction",
      action,
      primary
        ? enabled("reader")
          ? "点这里打开当前论文，接着上次保存的位置阅读。"
          : "点这里打开当前论文档案，查看阅读进度。"
        : paper
          ? "选一篇已导入的论文并设定期限。设好后，这里会出现「继续阅读」。"
          : "选择本地 PDF 加入论文库，再把它设为主要任务。以后可以从这里继续阅读。",
    ]);
  }
  if (enabled("task"))
    add(
      [
        "[data-tour=today-plan]",
        "今日计划",
        "普通待办可以勾选完成。关联任务会列出自动完成条件，点来源按钮可查看对应记录。",
      ],
      [
        ".weekstrip",
        "本周计划",
        "圆点表示当天有任务。点某一天，日历就会定位到那天的安排。",
      ],
    );
  if (enabled("paper"))
    add([
      "[data-tour=recent-paper]",
      "最近阅读",
      "这里保留最近打开的论文，方便回来查看。",
    ]);
  if (enabled("study"))
    add([
      "[data-tour=week-study]",
      "本周学习记录",
      "这里汇总本周记录的实际学习时长。点「查看」可以核对每日明细。",
    ]);
  if (enabled("idea"))
    add([
      ".idealink",
      "记下一个想法",
      "灵感出现时从这里命名和简述，之后到「科研想法」分阶段验证。",
    ]);
  add([
    ".pagehead .actions button",
    s.demoActive ? "返回个人工作空间" : "查看演示数据",
    s.demoActive
      ? "点这里可以从演示库回到自己的研究资料。"
      : "演示库里有样例论文、实验和计划。切换后也可以在这里回到个人资料。",
  ]);

  if (enabled("paper")) {
    start("paper", "集中管理本地论文与阅读进度，打开一篇可查看完整档案。");
    add(
      [
        "@导入论文",
        "导入论文",
        "选择 PDF 或扫描目录，核对标题、语言和同名记录后确认导入。",
      ],
      [".listbar", "筛选论文", "可输入文字，或按会议、年份和目录组合筛选。"],
    );
    if (paper) {
      add([
        ".record-card",
        "论文卡片",
        "从摘要、标签和阅读进度辨认论文，点卡片进入档案。",
      ]);
      route = { page: "detail", id: paper.id };
      add(
        [
          "@编辑档案",
          "编辑档案",
          "在这里补充作者、发表信息、核心方法和研究内容。",
        ],
        [
          "@编辑阶段",
          "阅读阶段",
          "调整阶段名称和顺序，读完一段就勾选对应阶段，进度会同步到计划。",
        ],
        ["@管理语言版本", "语言版本", "为同一篇论文补充或替换中文、英文 PDF。"],
        [
          "@历史",
          "历史版本",
          "浏览已保存的版本，先预览再决定是否恢复为新版本。",
        ],
        ["summary", "核心框架图", "展开这里，添加或查看论文的框架图片。"],
      );
      if (enabled("reader") && (paper.data.files?.en || paper.data.files?.zh)) {
        add(["@分屏阅读", "打开阅读器", "打开左侧原文、右侧笔记的阅读界面。"]);
        route = { page: "reader", id: paper.id };
        add(
          [".reader-controls", "版本与全屏", "点击语言切换 PDF，缺少的版本可以补充。「全屏阅读」放大当前原文，按 Esc 退出。"],
          [
            ".pdfpanel .toolbar",
            "阅读工具栏",
            "按页码跳转或调整缩放，输入原文中的词可以在 PDF 内查找。",
          ],
          [
            ".notepanel header",
            "阅读笔记",
            "右侧可边读边写，笔记自动保存到当前论文。",
          ],
          [
            ".notepanel .toolbar",
            "笔记编辑工具",
            "在空白段落输入 / 搜索指令，输入 $$$$ 插入独立公式。链接可使用选中文字或直接显示网址，其他用法见「快捷键与指令」。",
          ],
        );
        if (enabled("quickrecord"))
          add([
            "@快速记录",
            "快速记录",
            "把原文中的问题、局限性或创新点连同页码记入科研知识。",
          ]);
      }
    }
  }
  if (enabled("knowledge")) {
    start("knowledge", "在这里整理带有论文来源的知识，并比较不同论文的观点。");
    add(['[aria-label="按知识类型筛选"]', "按知识类型查看", "这里包含快速记录的全部 11 类。点「创新点」筛选知识，或点「数据集」等资源类型后打开档案；还能继续输入关键词。点「全部类型」恢复全部。"]);
    add([
      "@新建记录",
      "记录科研知识",
      "先选择来源论文，再填写条目类型、原始表述和出处。",
    ]);
    for (const [sub, text] of [
      ["category", "分类可以设置匹配关键词，用来归集不同论文中的同类观点。"],
      [
        "direction",
        "用研究方向归集围绕同一问题的材料，也能作为前沿论文检索词。",
      ],
      ["tag", "给不同类型的记录复用同一个标签，便于发现相关材料。"],
      ["候选匹配", "核对命中词和原始表述，再确认分类或拒绝建议。"],
      ["跨论文对比", "按分类或研究方向并列核对论文中的原文与来源。"],
    ]) {
      route = { page: "knowledge", sub };
      add([".tabs .selected", names[sub] || sub, text]);
    }
    add(
      [
        ".listbar",
        "缩小对比范围",
        "通过来源论文、年份、目录或标签收窄对比，只看相关条目。",
      ],
      [
        "@导出当前对比",
        "对比报告",
        "把当前筛选后的对比送入报告预览，再导出 PDF。",
      ],
    );
  }
  if (enabled("idea")) {
    start("idea", "从初步想法开始，逐步记录证据、预实验和可行性判断。");
    add([
      "@新建记录",
      "新建想法",
      "先写名称与初步描述，后续可以在档案里补全研究过程。",
    ]);
    const idea = first("idea");
    if (idea) {
      add([
        ".record-card",
        "想法卡片",
        "查看研究状态、下一阶段及关联材料，点开后可继续记录。",
      ]);
      route = { page: "detail", id: idea.id };
      add([
        "@追加判断",
        "追加可行性判断",
        "留下当时的判断、证据和下一步打算，也可记录暂停或终止的理由。",
      ]);
      if (idea.data.stages?.length)
        add([
          ".sheet .tabs",
          "研究阶段",
          "选择相应阶段写笔记，完成后勾选，列表中的进度会随之更新。",
        ]);
      add(
        [
          ".sheet details > summary",
          "相关科研知识与实验依据",
          "展开后查找已有材料，核实共同标签或来源，再决定是否关联。",
        ],
        [
          "@手动关联",
          "手动关联",
          "从工作空间选择已有记录，将证据与这个想法连起来。",
        ],
      );
    }
  }
  if (enabled("experiment")) {
    start("experiment", "集中管理作者原始结果、个人论文复现和个人想法实验。");
    add(['[aria-label="按实验来源筛选"]', "按实验来源查看", "点击来源标签只看这一类实验，也可继续输入关键词。点击「全部来源」恢复所有来源。"]);
    add([
      "@新建记录",
      "新建实验",
      "先选择实验来源，再指定所属论文或想法，便于日后追溯。",
    ]);
    const exp = first("experiment");
    if (exp) {
      route = { page: "detail", id: exp.id };
      add(
        [
          "@编辑档案",
          "实验条件",
          "记录目的、模型参数、运行环境、数据划分和对照方法。",
        ],
        [
          '[aria-label="实验状态"]',
          "实验状态",
          "选择待开始、进行中、完成等状态；依赖这个状态的计划会随之更新。",
        ],
        [
          "@添加结果",
          "添加结果",
          "为一个方法记录数据集、评价指标、数值和评测口径。",
        ],
        [
          "@保存命名版本",
          "实验版本",
          "在关键节点保存一份带名称的版本，之后可以回查记录和附件。",
        ],
        ["@添加日志", "实验附件", "添加日志或图片，保存复现实验时需要的材料。"],
      );
      if (enabled("notebook")) {
        add([
          "@添加 Notebook",
          "添加 Notebook",
          "附上本地 .ipynb 文件后，可以直接查看它已保存的代码和输出。",
        ]);
        const owner = rows.find(
          (r) =>
            r.type === "experiment" &&
            r.data.attachments?.some((a: Data) => a.key?.endsWith(".ipynb")),
        );
        const file = owner?.data.attachments.find((a: Data) =>
          a.key?.endsWith(".ipynb"),
        );
        if (owner && file) {
          route = { page: "notebook", id: owner.id, sub: file.key };
          add(
            [
              ".listbar",
              "浏览 Notebook",
              "查找单元格或输出，也可只看代码或结果。这里展示文件中保存的内容。",
            ],
            [
              "@导出原件",
              "导出 Notebook",
              "要在自己的环境运行代码时，可从这里取出原始文件。",
            ],
          );
        }
      }
    }
  }
  for (const type of ["dataset", "metric"]) {
    if (!enabled(type)) continue;
    const dataset = type === "dataset";
    start(
      type,
      dataset
        ? "在这里统一维护实验中复用的数据集和来源。"
        : "在这里统一记录指标定义和计算口径，便于比较多次实验。",
    );
    add(
      [
        "@新建记录",
        dataset ? "登记数据集" : "定义评价指标",
        dataset
          ? "选择单跳问答、多跳问答或普通数据集，再填名称与说明。列表可以按类型和关键词组合筛选。"
          : "填明简称、单位、取值范围与优化方向，必要时补充公式。",
      ],
      [
        ".listbar .inputicon",
        "查找" + names[type],
        "输入名称或已记录的说明，快速缩小当前列表。",
      ],
    );
    const record = first(type);
    if (record) {
      route = { page: "detail", id: record.id };
      add([
        "@手动关联",
        "关联研究材料",
        "在这里补充相关记录。复用本资源的实验结果会列在关联记录区域。",
      ]);
    }
  }
  if (enabled("graph")) {
    start("graph", "从已确认的关系查看论文、想法、实验和资源之间的联系。");
    add(
      [
        '[aria-label="可视化模式"]',
        "图谱模式",
        "切换综合图谱或专题视图，集中查看一种研究关系。",
      ],
      [
        ".scopepicker",
        "选择来源范围",
        "来源随左侧类型变化。选「标签」后只列标签，可搜索、多选并应用。描边节点是起点，「恢复全部」恢复当前类型的全部来源。",
      ],
      [
        '[aria-label="关系层数"]',
        "关系层数",
        "选择一层或两层关系，调整从来源向外展示的范围。",
      ],
      [
        ".graphcanvas",
        "查看节点与连线",
        "点知识节点看右侧类型标签：创新点为紫色，优点为绿色，局限性为红色。标签下可查看已记录的出处。点连线查看关系说明。",
      ],
        [
          ".graph-view-actions button[aria-pressed]",
          "滚轮缩放",
          "默认可直接用滚轮浏览页面。开启后，把指针放在图上滚动即可放大或缩小；再次点击恢复普通滚动。",
        ],
        [
          "@全屏图表",
          "全屏图表",
          "扩大当前图表的查看区域，全屏时仍可切换视图。按 Esc 或点「退出全屏」返回。",
        ],
      [
        "@保存成果",
        "保存图谱",
        "为当前视图命名，保存为可回看的快照，也可用于科研报告。",
      ],
    );
    route = { page: "graph", sub: "词云" };
    add([
      '[aria-label="词云来源"]',
      "词云",
      "选择文本来源，用停用词和别名调整关键词，再点词追溯记录。",
    ]);
    route = { page: "graph", sub: "研究方向树" };
    add([".direction-tree-sheet h2", "研究方向树", "选择一个研究方向，点击问题向右展开关联论文、局限性或想法。点末端记录查看来源。"]);
    route = { page: "graph", sub: "论文共同点" };
    add([".sheet h2", "论文共同点", "先选类型，再点单元格查看该类型的依据与出处。选「全部共同点」可同时查看该论文已记录的创新点、优点和局限性。"]);
    route = { page: "graph", sub: "研究问题证据表" };
    add([".evidence-sheet h2", "研究问题证据表", "逐个问题整理支持、相反或受限、尚待验证的记录，单独关联实验，点击来源页码核对依据。"]);
    route = { page: "graph", sub: "资源使用频率" };
    add([
      ".sheet h2",
      "资源使用频率",
      "按关联论文与实验数查看资源使用排行，点资源可以追溯明细。",
    ]);
  }
  if (enabled("discovery")) {
    start(
      "discovery",
      "按研究主题查找新论文，查看摘要和原文，再决定是否纳入本地资料。",
    );
    add(
      [
        ".discovery-query",
        "研究方向或关键词",
        "输入自己的关键词，或从本地研究方向和标签里选一个。",
      ],
      [
        ".listbar label",
        "论文来源",
        "勾选需要查询的平台，可同时选 arXiv 和 Hugging Face Papers。",
      ],
      [
        "@检索论文",
        "检索论文",
        "将查询词发送到勾选的平台。结果去重后分页展示，可以打开原文或录入本地 PDF。",
      ],
    );
  }
  if (enabled("task")) {
    start("task", "在日历中安排阅读、实验和普通待办。");
    add(
      [
        "@新建计划",
        "新建计划",
        "设定起止时间、完成条件与提醒提前量。普通待办手动完成，关联任务按来源进度自动完成。",
      ],
      [
        ".listbar",
        "日期与任务筛选",
        "切换日视图或周视图，按日期查看全部、未完成或逾期任务。",
      ],
      [
        ".calwrap",
        "日历时段",
        "任务按时间显示，点击可编辑。点「全屏时刻表」可以一屏查看全天，按 Esc 返回。",
      ],
      [
        ".content > h2",
        "时段任务",
        "这里列出当前时段的任务，可查看完成条件与来源，或编辑、移除。",
      ],
    );
  }
  if (enabled("study")) {
    start("study", "记录真实学习时间，并查看各天的时长变化。");
    add(
      [
        ".pagehead .actions .actions",
        "学习计时",
        "开始后可暂停、继续，最后点「结束并记录」。暂停时段会从用时中扣除。",
      ],
      [
        "@记录时长",
        "补记学习时间",
        "已经结束的学习活动，可以在这里补录日期和实际分钟数。",
      ],
      [
        ".listbar",
        "统计区间",
        "选择单日、近七天或近三十天，也可以改截止日期。",
      ],
      [
        ".study-chart-head",
        "学习统计",
        enabled("statistics")
          ? "在这里切换学习时长与同期计划完成率，核对同一时段的投入和完成情况。"
          : "图中显示所选时段实际记录的学习分钟数。",
      ],
      [
        ".sheet > h2",
        "学习记录",
        "逐项核对所选时段的活动、日期和分钟数，必要时编辑或移除。",
      ],
    );
  }
  group = "全局搜索";
  route = { page: "search" };
  add(
    [
      ".searchbox",
      "搜索工作空间",
      "按 Ctrl + K 聚焦，输入关键词并回车，查找本地资料。",
    ],
    [
      ".listbar",
      "筛选搜索结果",
      "按类型、修改日期或所属论文缩小范围，点结果可回到原记录。",
    ],
  );
  group = "科研报告";
  route = { page: "report", id: paper?.id };
  add(
    [".noprint > label", "报告标题", "为本次报告填写标题。"],
    [
      ".noprint summary",
      "选择报告材料",
      "展开后筛选并勾选要纳入报告的本地记录。",
    ],
    [
      ".noprint > .checkgrid",
      "选择报告内容",
      "按需纳入基础档案、笔记、实验结果或可视化，并在下方核对预览。",
    ],
    ["@导出 PDF", "导出报告", "保存所选完整内容为 PDF，跨页材料也会一并导出。"],
  );
  start("settings", "管理工作空间、资料备份、外观、提醒和帮助。");
  add(
    [
      "@打开或新建工作空间",
      "切换工作空间",
      "选择资料目录，打开已有研究空间或新建一个。",
    ],
    [
      "@备份到目录",
      "备份资料",
      "把当前资料备份到选定目录，以后可恢复到新位置。",
    ],
    ["@选择导出目录", "报告导出目录", "选择常用的 PDF 保存位置。"],
  );
  for (const [sub, target, title, text] of [
    [
      "功能与布局",
      ".settings-sheet .line",
      "功能与侧栏布局",
      "侧栏显示决定入口是否出现；切换启用状态时可核对受影响的关联功能。",
    ],
    [
      "会议期刊",
      "@新增会议 / 期刊",
      "维护会议与期刊",
      "在这里新增来源名称，以后填写论文档案时可直接选用。",
    ],
    [
      "回收站",
      "[placeholder='按名称或类型筛选']",
      "找回移除的记录",
      "按名称或类型查找移除的条目，可以恢复到原工作空间。",
    ],
    [
      "外观与提醒",
      ".app-icon-picker",
      "选择应用图标",
      "选择图案后，侧栏、窗口和托盘图标会一起更新。",
    ],
    [
      "外观与提醒",
      "[data-window-close]",
      "选择关闭窗口的方式",
      "可选每次询问、收起到托盘或退出研序。收起后，单击托盘图标回到当前页面，右键可以暂停计时或退出。",
    ],
    [
      "外观与提醒",
      "@选择本地背景图",
      "设置背景",
      "选取本地图片，再调整不透明度。上方还可以切换主题。",
    ],
    [
      "外观与提醒",
      ".settings-sheet input[type=time]",
      "设置提醒",
      "启用需要的提醒，并在这里设定每天检查计划的时间。",
    ],
    [
      "帮助与快捷键",
      "@打开使用手册",
      "查阅使用手册",
      "想核对某个操作时，打开可搜索的文字手册。今后也可以从这里重新启动向导。",
    ],
    [
      "帮助与快捷键",
      ".shortcut-search",
      "查找快捷键",
      "输入操作名称或按键组合，即可筛选下方的快捷键列表。",
    ],
  ]) {
    route = { page: "settings", sub };
    add([target, title, text]);
  }
  return steps;
}
