import { Paged } from "./pagination";
import { Choice } from "./choice";
import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { common, createLowlight } from "lowlight";
import "highlight.js/styles/github.css";
import { ParagraphIndent } from "./indent";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import katex from "katex";
import "katex/dist/katex.min.css";
import { portableMarkdown, importMarkdown, markdownHTML } from "./markdown";
import {
  Bold,
  Italic,
  Underline,
  Sigma,
  Table2,
  ImagePlus,
  List,
  Highlighter,
  ListTree,
} from "lucide-react";
import { Data, Modal, useUI } from "./base";
export const safeMarkdown = markdownHTML;
type Formula = { latex: string; block: boolean; pos?: number };
export function Rich({
  value,
  save,
  readonly = false,
}: {
  value?: Data;
  save?: (doc: Data) => void;
  readonly?: boolean;
}) {
  const u = useUI(),
    saveRef = useRef(save);
  saveRef.current = save;
  const [formula, setFormula] = useState<Formula | null>(null),
    [pinned, pin] = useState(false),
    [tick, redraw] = useState(0),
    [active, setActive] = useState(0),
    [menu, setMenu] = useState(false),
    [commandQuery, setCommandQuery] = useState(""),
    [cursor, setCursor] = useState(0),
    [help, setHelp] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    md = useRef<HTMLInputElement>(null),
    wrap = useRef<HTMLDivElement>(null);
  function addImage(blob: File) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(blob.type)) return;
    const r = new FileReader();
    r.onload = () =>
      ed
        ?.chain()
        .focus()
        .setImage({ src: String(r.result) })
        .run();
    r.readAsDataURL(blob);
  }
  const maths = (block: boolean) => ({
    onClick: (n: any, pos: number) => {
      if (!readonly) setFormula({ latex: n.attrs.latex, block, pos });
    },
    katexOptions: { throwOnError: false, trust: false, displayMode: block },
  });
  const ed = useEditor({
    extensions: [
      ParagraphIndent,
      StarterKit.configure({ codeBlock: false, link: { openOnClick: false } }),
      CodeBlockLowlight.configure({ lowlight: createLowlight(common) }),
      TableKit,
      Image.configure({ allowBase64: true }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TaskList,
      TaskItem,
      InlineMath.configure(maths(false)),
      BlockMath.configure(maths(true)),
    ],
    content: value || { type: "doc", content: [{ type: "paragraph" }] },
    editable: !readonly,
    onUpdate: ({ editor }) => {
      saveRef.current?.(editor.getJSON());
      redraw((n) => n + 1);
    },
    editorProps: {
      transformPastedHTML: (html) => {
        const fragment = new DOMParser().parseFromString(html, "text/html");
        for (const img of fragment.querySelectorAll("img"))
          if (
            !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(
              img.getAttribute("src") || "",
            )
          )
            img.remove();
        return fragment.body.innerHTML;
      },
      handlePaste: (_v, e) => {
        const img = Array.from(e.clipboardData?.files || []).find((f) =>
          f.type.startsWith("image/"),
        );
        if (img) {
          addImage(img);
          return true;
        }
        return false;
      },
      handleTextInput: (v, from, to, text) => {
        const pos = v.state.doc.resolve(from);
        if (!v.editable || v.composing || from !== to || pos.parent.type.name !== "paragraph" ||
            pos.parentOffset !== pos.parent.content.size || pos.parent.textContent + text !== "$$$$") return false;
        v.dispatch(v.state.tr.delete(pos.start(), to));
        setFormula({ latex: "", block: true });
        return true;
      },
      handleKeyDown: (v, e) => {
        if (!v.editable || e.isComposing || v.composing) return false;
        const { $from, empty } = v.state.selection;
        if (e.key === "/" && empty && $from.parent.type.name === "paragraph" && !$from.parent.content.size) {
          setCommandQuery("");
          setCursor(0);
          setMenu(true);
          return true;
        }
        if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.code === "KeyM") {
          setFormula({ latex: "", block: true });
          return true;
        }
        if (e.key === "Escape") setMenu(false);
        return false;
      },
    },
  });
  useEffect(() => {
    if (!ed || !wrap.current) return;
    const nodes = Array.from(
      wrap.current.querySelectorAll(".tiptap :is(h1,h2,h3,h4,h5,h6)"),
    );
    const ob = new IntersectionObserver((entries) => {
      const seen = entries.find((e) => e.isIntersecting);
      if (seen) setActive(nodes.indexOf(seen.target));
    });
    nodes.forEach((n) => ob.observe(n));
    return () => ob.disconnect();
  }, [ed, tick]);
  if (!ed) return null;
  const headings = Array.from(
    ed.view.dom.querySelectorAll("h1,h2,h3,h4,h5,h6"),
  );
  function indent(delta: number) {
    if (!ed) return;
    const node = ed.isActive("heading") ? "heading" : "paragraph";
    ed.chain()
      .focus()
      .updateAttributes(node, {
        indent: Math.max(
          0,
          Math.min(8, (ed.getAttributes(node).indent || 0) + delta),
        ),
      })
      .run();
  }
  const cmds: Record<string, () => void> = {
    行内公式: () => setFormula({ latex: "", block: false }),
    独立公式: () => setFormula({ latex: "", block: true }),
    插入表格: () =>
      ed
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
    增加行: () => ed.chain().focus().addRowAfter().run(),
    删除行: () => ed.chain().focus().deleteRow().run(),
    增加列: () => ed.chain().focus().addColumnAfter().run(),
    删除列: () => ed.chain().focus().deleteColumn().run(),
    待办清单: () => ed.chain().focus().toggleTaskList().run(),
    编号列表: () => ed.chain().focus().toggleOrderedList().run(),
    引用: () => ed.chain().focus().toggleBlockquote().run(),
    代码块: () => ed.chain().focus().toggleCodeBlock().run(),
    分割线: () => ed.chain().focus().setHorizontalRule().run(),
    删除线: () => ed.chain().focus().toggleStrike().run(),
    居中: () => ed.chain().focus().setTextAlign("center").run(),
    左对齐: () => ed.chain().focus().setTextAlign("left").run(),
    恢复文字颜色: () => ed.chain().focus().unsetColor().run(),
    增加缩进: () => indent(1),
    减少缩进: () => indent(-1),
    右对齐: () => ed.chain().focus().setTextAlign("right").run(),
    清除高亮: () => ed.chain().focus().unsetHighlight().run(),
    链接: async () => {
      if (ed.isActive("codeBlock") || ed.isActive("code")) {
        u.notice("请在普通正文中插入链接。");
        return;
      }
      const { empty } = ed.state.selection;
      const existing = empty && ed.getAttributes("link").href;
      const insertText = empty && !existing;
      const v = await u.ask(existing ? "编辑链接" : "插入链接", [
        { k: "url", label: "网址", type: "url", required: true, value: existing || "" },
        ...(insertText ? [{ k: "label", label: "显示文字（留空显示网址）" }] : []),
      ], "保存", ({ url }) => URL.canParse(url) && /^https?:\/\//i.test(url.trim())
        ? "" : "请输入以 https:// 或 http:// 开头的完整网址。");
      if (ed.isDestroyed) return;
      if (!v) { ed.commands.focus(); return; }
      const href = v.url.trim();
      const chain = ed.chain().focus();
      if (insertText) {
        chain.command(({ tr, state }) => {
          const link = state.schema.marks.link.create({ href });
          const marks = link.addToSet(tr.storedMarks ?? tr.selection.$from.marks());
          tr.replaceSelectionWith(state.schema.text(v.label.trim() || href, marks), false);
          tr.removeStoredMark(link.type);
          return true;
        }).run();
      } else {
        if (existing) chain.extendMarkRange("link");
        chain.setLink({ href }).run();
      }
    },
    撤销: () => ed.chain().focus().undo().run(),
    重做: () => ed.chain().focus().redo().run(),
    "导入 Markdown": () => md.current?.click(),
    "导出 Markdown": () => {
      const url = URL.createObjectURL(
        new Blob([portableMarkdown(ed.getHTML(), ed.getJSON())], {
          type: "text/markdown",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "科研笔记.md";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      u.notice("已发起 Markdown 导出，文件包含可还原的富文档扩展。");
    },
  };
  const matches = Object.keys(cmds).filter(k => k.toLowerCase().includes(commandQuery.toLowerCase().trim()));
  function runCommand(name: string) {
    setMenu(false);
    cmds[name]();
  }
  return (
    <div ref={wrap} className={"rich " + (readonly ? "readonly" : "")}>
      {!readonly && (
        <div className="toolbar">
          <Choice
            aria-label="段落样式"
            defaultValue=""
            onPick={(key) => {
              const n = Number(key);
              n
                ? ed
                    .chain()
                    .focus()
                    .setHeading({ level: n as 1 })
                    .run()
                : ed.chain().focus().setParagraph().run();
            }}
          >
            <option value="">正文</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                标题 {n}
              </option>
            ))}
          </Choice>
          {[
            [Bold, "粗体", () => ed.chain().focus().toggleBold().run()],
            [Italic, "斜体", () => ed.chain().focus().toggleItalic().run()],
            [
              Underline,
              "下划线",
              () => ed.chain().focus().toggleUnderline().run(),
            ],
            [List, "列表", () => ed.chain().focus().toggleBulletList().run()],
            [Sigma, "公式", cmds["行内公式"]],
            [Table2, "表格", cmds["插入表格"]],
            [ImagePlus, "图片", () => file.current?.click()],
          ].map(([Icon, title, fn]: any) => (
            <button
              key={title}
              title={title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={fn}
            >
              <Icon size={15} />
            </button>
          ))}
          <label className="color" title="文字颜色">
            A
            <input
              type="color"
              onChange={(e) =>
                ed.chain().focus().setColor(e.target.value).run()
              }
            />
          </label>
          <label className="color" title="背景高亮">
            <Highlighter size={15} />
            <input
              type="color"
              onChange={(e) =>
                ed.chain().focus().setHighlight({ color: e.target.value }).run()
              }
            />
          </label>
          <Choice
            title="字号"
            defaultValue=""
            onPick={(key) =>
              ed
                .chain()
                .focus()
                .setFontSize(key + "px")
                .run()
            }
          >
            <option value="">字号</option>
            {[12, 14, 16, 18, 20, 24, 32].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Choice>
          <button onClick={() => { setCommandQuery(""); setCursor(0); setMenu(!menu); }}>更多</button>
          <button onClick={() => { setMenu(false); setHelp(true); }}>快捷键与指令</button>
          <input
            ref={file}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              if (e.target.files?.[0]) addImage(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={md}
            hidden
            type="file"
            accept=".md,.markdown"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const doc = importMarkdown(await f.text());
                if (!ed.isDestroyed) ed.chain().focus().insertContent(doc).run();
              } catch {
                u.notice("未能导入 Markdown，请检查文件中的富文档扩展是否完整。");
              }
            }}
          />
        </div>
      )}
      {menu && (
        <div className="commandmenu" onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
        }}>
          <input autoFocus aria-label="搜索编辑指令" placeholder="搜索指令，例如「公式」或「表格」"
            value={commandQuery} onChange={e => { setCommandQuery(e.target.value); setCursor(0); }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Escape") { e.stopPropagation(); setMenu(false); ed.commands.focus(); }
              if (["ArrowDown","ArrowUp"].includes(e.key) && matches.length) {
                e.preventDefault(); setCursor((cursor + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
              }
              if (e.key === "Enter" && matches[cursor]) { e.preventDefault(); runCommand(matches[cursor]); }
            }} />
          {matches.map((k,i) => (
            <button
              key={k}
              className={i === cursor ? "command-current" : ""}
              onMouseDown={e => e.preventDefault()}
              onClick={() => runCommand(k)}
            >
              {k}
            </button>
          ))}
          {!matches.length && <small>没有匹配的指令</small>}
        </div>
      )}
      {help && <Modal title="文档编辑快捷键与指令" close={() => { setHelp(false); ed.commands.focus(); }}>
        <section className="editor-reference">
          <h3>插入内容</h3>
          <p>在空白正文段落输入 <kbd>/</kbd>，接着输入名称，例如「表格」。用 ↑ ↓ 选择，Enter 执行，Esc 返回正文。也可以随时点击「更多」。</p>
          <p>在空白正文段落输入 <kbd>$$$$</kbd> 打开独立公式，直接写 LaTeX，预览后点击「保存公式」。正文内的斜杠和代码块里的美元符号可照常输入。</p>
          <p>插入链接时，选中的文字会成为链接。在光标处可以填写显示文字，留空会直接显示网址。</p>
          <h3>常用快捷键</h3>
          <dl>{[["独立公式","Ctrl + Alt + M"],["粗体 / 斜体 / 下划线","Ctrl + B / I / U"],["撤销 / 重做","Ctrl + Z / Ctrl + Shift + Z"]].map(([name,key])=><div key={name}><dt>{name}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
          <h3>可搜索的指令</h3><p>{Object.keys(cmds).map(k=>"/"+k).join("　")}</p>
        </section>
      </Modal>}
      <EditorContent editor={ed} />
      {!!headings.length && !readonly && (
        <aside className={"toc " + (pinned ? "pinned" : "")}>
          <button title="固定或收起目录" onClick={() => pin(!pinned)}>
            <ListTree size={16} />
          </button>
          <Paged>
            {headings.map((h, i) => (
              <button
                className={i === active ? "here" : ""}
                key={i}
                onClick={() => h.scrollIntoView({ block: "center" })}
              >
                <span>{h.textContent}</span>
              </button>
            ))}
          </Paged>
        </aside>
      )}
      {formula && (
        <Modal title="编辑 LaTeX 公式" close={() => setFormula(null)}>
          <label>
            公式源码
            <textarea
              autoFocus
              value={formula.latex}
              onChange={(e) =>
                setFormula({ ...formula, latex: e.target.value })
              }
            />
          </label>
          <div className="actions">
            {Object.entries({
              分数: "\\frac{a}{b}",
              根号: "\\sqrt{x}",
              下标: "x_i",
              上标: "x^2",
              求和: "\\sum_{i=1}^{n}",
              积分: "\\int_a^b",
              编号: "\\tag{1}",
              矩阵: "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}",
            }).map(([k, v]) => (
              <button
                key={k}
                onClick={() =>
                  setFormula({ ...formula, latex: formula.latex + v })
                }
              >
                {k}
              </button>
            ))}
          </div>
          <div
            className="mathpreview"
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(formula.latex, {
                throwOnError: false,
                trust: false,
                displayMode: formula.block,
              }),
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={formula.block}
              disabled={formula.pos !== undefined}
              onChange={(e) =>
                setFormula({ ...formula, block: e.target.checked })
              }
            />
            独立公式
          </label>
          <footer>
            <button
              onClick={() => navigator.clipboard.writeText(formula.latex)}
            >
              复制源码
            </button>
            <button
              className="primary"
              onClick={() => {
                const { latex, pos, block } = formula;
                if (!latex.trim()) return;
                try {
                  katex.renderToString(latex, { throwOnError: true, displayMode: block });
                } catch {
                  u.notice("公式语法有误，源码已保留在输入框中。");
                  return;
                }
                const c = ed.chain().focus();
                if (pos !== undefined)
                  block
                    ? c.updateBlockMath({ latex, pos }).run()
                    : c.updateInlineMath({ latex, pos }).run();
                else
                  block
                    ? c.insertBlockMath({ latex }).run()
                    : c.insertInlineMath({ latex }).run();
                setFormula(null);
              }}
            >
              保存公式
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}
