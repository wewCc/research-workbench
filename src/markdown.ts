import Turndown from "turndown";
import { marked } from "marked";
import katex from "katex";
import DOMPurify from "dompurify";
import type { JSONContent } from "@tiptap/core";
const marker = "<!-- research-workbench-v1:";
function checksum(text: string) {
  let value = 2166136261;
  for (const c of text.replaceAll("\r", ""))
    value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return (value >>> 0).toString(16);
}
export function portableMarkdown(html: string, doc: JSONContent) {
  const td = new Turndown();
  td.keep(["table", "span", "mark", "img", "div"]);
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const body = td.turndown(html);
  return body + "\n\n" + marker + checksum(body) + ":" + btoa(raw) + " -->\n";
}
export function cleanDoc(node: JSONContent) {
  if (!node || typeof node !== "object") throw Error("文档结构无效。");
  if (
    node.type === "image" &&
    !/^data:image\/(png|gif|jpeg|webp);base64,/i.test(node.attrs?.src || "")
  )
    throw Error("仅支持嵌入的本地图像。");
  for (const m of node.marks || [])
    if (m.type === "link" && !/^https?:\/\//i.test(m.attrs?.href || ""))
      throw Error("链接协议无效。");
  for (const child of node.content || []) cleanDoc(child);
}
export function importMarkdown(text: string): JSONContent | string {
  const i = text.lastIndexOf(marker);
  if (i < 0) return markdownHTML(text, true);
  const encoded = text
    .slice(i + marker.length)
    .trim()
    .replace(/\s*-->\s*$/, "");
  const split = encoded.indexOf(":");
  const visible = text.slice(0, i).trimEnd();
  if (split >= 0 && checksum(visible) !== encoded.slice(0, split))
    return markdownHTML(visible, true);
  const bytes = Uint8Array.from(
    atob(split >= 0 ? encoded.slice(split + 1) : encoded),
    (ch) => ch.charCodeAt(0),
  );
  const doc = JSON.parse(new TextDecoder().decode(bytes));
  if (doc.type !== "doc") throw Error("富文档扩展无效。");
  cleanDoc(doc);
  return doc;
}
export function markdownHTML(text: string, forEditor = false) {
  const formulas: string[] = [],
    nonce = crypto.randomUUID().replaceAll("-", "");
  const prepared = text.replace(
    /(`{3,})[\s\S]*?\1|`[^`\n]*`|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g,
    (match, _code, block, inline) => {
      if (block === undefined && inline === undefined) return match;
      const i = formulas.length;
      if (forEditor) {
        const el = document.createElement(block === undefined ? "span" : "div");
        el.setAttribute(
          "data-type",
          block === undefined ? "inline-math" : "block-math",
        );
        el.setAttribute("data-latex", block ?? inline);
        formulas.push(el.outerHTML);
      } else
        formulas.push(
          katex.renderToString(block ?? inline, {
            displayMode: block !== undefined,
            throwOnError: false,
            trust: false,
          }),
        );
      return nonce + "M" + i + "M";
    },
  );
  const html = DOMPurify.sanitize(marked.parse(prepared, { async: false }), {
    ALLOWED_TAGS: [
      "p",
      "strong",
      "em",
      "del",
      "s",
      "u",
      "a",
      "code",
      "pre",
      "blockquote",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "ol",
      "ul",
      "li",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "br",
      "hr",
    ],
    ALLOWED_ATTR: [],
  });
  return html.replace(
    new RegExp(nonce + "M(\\d+)M", "g"),
    (_, i) => formulas[Number(i)],
  );
}
