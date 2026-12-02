import extractionTemplate from "../electron/extraction-template.json";
import { useEffect, useRef, useState } from "react";
import { Copy, X } from "lucide-react";

export const extractionGuideTitle = "AI 论文提取指南";
const sections = ["提取清单", "提取提示词", "JSON 模板", "核对与录入"] as const;
type Section = (typeof sections)[number];

const fields = [
  [
    "论文档案",
    "题名、作者原序、语言版本、会议或期刊、发表状态、正式发表日期、预印本日期、DOI 或 arXiv ID、原文链接。",
    "论文库 → 导入论文；其余字段在「编辑档案」补齐。",
  ],
  [
    "研究内容",
    "用一句话说清研究问题，再写核心方法、技术路线和主要发现。写明结论在哪些条件下成立。",
    "论文档案 → 核心方法、研究内容与技术路线；综合摘要放在阅读笔记。",
  ],
  [
    "知识与出处",
    "把研究问题、创新点、优点、缺点、局限性、改进方向拆成独立条目。每条附文件名、语言、PDF 页码和一句支持它的原文。",
    "快速记录 → 记录类型、名称或原始表述、来源页码或表号。",
  ],
  [
    "资源与结果",
    "有实验时，提取数据集与划分、指标与单位、方法与基线、数值、样本量及评价口径。每行结果都要能对应到原表。",
    "先核对已有数据集和评价指标，再到论文档案 → 新建实验 → 作者原始结果。",
  ],
  [
    "建议关联",
    "给出值得关联的研究方向、标签或已有记录名称，并写清理由。若希望匹配自己的资料，可另附已有名称清单。",
    "论文档案 → 手动关联。先按类型搜索已有条目，再确认目标。",
  ],
];
const template = JSON.stringify(extractionTemplate, null, 2);
const prompt = `请阅读我提供的论文和可选附录，按下方 JSON 模板提取内容，供我核对后录入科研工作台。

1. 一篇论文输出一个 JSON 对象。同一篇的英文原版和中文译本合并题录，证据按实际使用的文件分别定位。多篇不同论文分别输出，不混用数据。
2. 用中文概括，保留作者顺序、方法和数据集的原名。论文档案的关键词填写原文列出的关键词；作者未列关键词时填 []，阅读归纳的主题可放入建议标签。区分正式发表与预印本；只知道年份时不要补造月日。无法确认的单值填 null，缺少条目的列表填 []。模板中数组里的对象只是条目格式，没有内容时清空。
3. 每条主要发现、知识、资源和结果都注明出处。PDF 页码从文件第一页算 1；若只有印刷页码、表号或网页文本，PDF页码填 null，把可核实的定位写入图表编号或待核实。原文短句保留原语言，避免用概括冒充引文。
4. 知识类型可用「研究问题、创新点、优点、缺点、局限性、改进方向」。区分作者的原文判断与读者推断；进一步的推测写入待核实。每条只表达一个意思。
5. 数据集的类型按主要任务填写「单跳问答」「多跳问答」或「普通数据集」。检索、混合及依据不足时归入普通数据集。实验按“方法 × 数据集及划分 × 指标 × 评测条件”逐条记录。保留原文数值、单位和误差；说明哪个是基线、哪个是本文方法。若论文没有定量实验，对应列表留空。作者报告的结果归为作者原始结果。
6. 如提供了已有方向、标签或资源名，优先匹配原名；其他建议标明依据，等待我确认。遇到看不清的表格、版本间不同的数字或证据不足时，把问题写入待核实。

如果我只提供摘要或节选，提取范围限于可见材料，在待核实中标明缺少的正文或附录。只返回有效 JSON，沿用模板中的中文键名。`;
const example = JSON.stringify(
  {
    类型: "局限性",
    名称或原始表述: "实验仅覆盖单跳问题，多跳表现仍待验证。",
    出处: {
      文件名: "示例论文-en.pdf",
      语言版本: "英文原版",
      PDF页码: 8,
      图表编号: null,
      原文短句: "We evaluate only on single-hop questions.",
    },
  },
  null,
  2,
);

export function PaperExtractionGuide({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [active, select] = useState<Section>("提取清单");
  const [status, setStatus] = useState("");
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [active]);
  async function copy(text: string, success: string) {
    try {
      await window.workbench.copyGuideText(text);
      setStatus(success);
    } catch {
      setStatus("写入系统剪贴板失败，请再点一次复制。");
    }
  }
  function dismiss() {
    dialog.current?.close();
    close();
  }
  return (
    <dialog
      className="guide extraction-guide"
      ref={dialog}
      aria-label={extractionGuideTitle}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <header>
        <h2>{extractionGuideTitle}</h2>
        <button aria-label="关闭提取指南" onClick={dismiss}>
          <X size={17} />
        </button>
      </header>
      <div className="guide-layout">
        <aside>
          <nav aria-label="提取指南目录">
            {sections.map((s) => (
              <button
                key={s}
                aria-current={s === active ? "page" : undefined}
                onClick={() => {
                  select(s);
                  setStatus("");
                }}
              >
                {s}
              </button>
            ))}
          </nav>
        </aside>
        <div className="guide-lesson" ref={body}>
          <h2>{active}</h2>
          {active === "提取清单" && (
            <>
              <p>
                把论文 PDF 和下方可复制的提示词一起交给你使用的
                AI。有补充实验时一并提供附录，并说明你最关心的研究问题。这个指南在本地打开，文件由你选择是否提供给外部工具。
              </p>
              <dl>
                {fields.map(([name, what, where]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{what}</dd>
                    <dd className="extraction-path">{where}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {active === "提取提示词" && (
            <>
              <p>
                点击下方「复制提示词和模板」即可一次带走完整指令和 JSON
                结构。你也可以在发送前补一句，例如“请重点提取检索触发条件、效果和成本”。
              </p>
              <pre>{prompt}</pre>
            </>
          )}
          {active === "JSON 模板" && (
            <>
              <p>
                每篇论文一份。数组中的空对象表示一条记录的填写结构；原文有多条结果就增加多条，没有则返回空数组。
              </p>
              <button onClick={() => copy(template, "已复制 JSON 模板。")}>
                <Copy size={15} />
                仅复制 JSON 模板
              </button>
              <pre>{template}</pre>
            </>
          )}
          {active === "核对与录入" && (
            <>
              <p>
                先对照首页核实题名和版本，再抽查关键结论与每个数值的来源页。下方是一条虚构的知识条目示例。
              </p>
              <pre>{example}</pre>
              <p>
                打开英文 PDF 第 8
                页核对原句。在「快速记录」中选「局限性」，填入中文表述和页码
                8；保存后可从条目跳回这一页。
              </p>
              <p>
                核对实验时，把同一张表的不同方法和指标分别录入；遇到原文与译本不一致，保留版本信息并查看原表。最后逐项确认建议关联和待核实项。
              </p>
              <p>
                在论文库打开「JSON 结构化录入」，粘贴完整对象，核对预览后确认录入。已有论文可补充档案，新建论文可稍后在「管理语言版本」中添加本地 PDF。
              </p>
            </>
          )}
        </div>
      </div>
      <footer>
        <small role="status">{status}</small>
        <button
          className="primary"
          onClick={() =>
            copy(
              prompt + "\n\nJSON 模板\n" + template,
              "已复制完整提示词和 JSON 模板。",
            )
          }
        >
          <Copy size={15} />
          复制提示词和模板
        </button>
      </footer>
    </dialog>
  );
}
