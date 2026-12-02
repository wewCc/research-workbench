import { useEffect, useRef, useState } from "react";
import { api, Modal, names, useUI } from "./base";
import { Paged } from "./pagination";

type Preview = {
  title: string;
  existing: boolean;
  knowledge: number;
  resultCount: number;
  resources: { type: string; name: string; reused: boolean }[];
  suggestions: { label: string; name: string; reason?: string; available: boolean; status: string }[];
  pending: string[];
};

export function StructuredPaperInput({ close }: { close: () => void }) {
  const u = useUI();
  const [text, edit] = useState("");
  const [check, setCheck] = useState<{ text: string; result?: Preview; error?: string }>();
  const [confirmSuggestions, setConfirmSuggestions] = useState(false);
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  useEffect(() => {
    if (!text.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await api.structuredPaper({ text });
        if (active) setCheck({ text, ...response });
      } catch (e) {
        if (active) setCheck({ text, error: String(e) });
      }
    }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [text]);
  const current = check?.text === text ? check : undefined;
  const preview = current?.result;
  async function submit() {
    if (!preview || locked.current) return;
    locked.current = true;
    setSaving(true);
    try {
      const response = await u.act("structuredPaper", { text, save: true, confirmSuggestions });
      if (response.error) setCheck({ text, error: response.error });
      else {
        close();
        u.go({ page: "detail", id: response.result.paperId });
      }
    } catch (e) { setCheck({ text, error: String(e) }); }
    finally { locked.current = false; setSaving(false); }
  }
  return <Modal title="JSON 结构化录入" close={() => { if (!locked.current) close(); }}>
    <div className="structured-input">
      <label htmlFor="paper-json">论文 JSON</label>
      <small id="paper-json-help">从「AI 论文提取指南」取得模板，粘贴一篇论文的完整对象。只填写有依据的内容，PDF 可稍后添加。</small>
      <textarea id="paper-json" aria-describedby="paper-json-help" aria-invalid={!!current?.error}
        placeholder={'{ "论文档案": { "标题": "论文题名" } }'} autoFocus spellCheck={false}
        value={text} disabled={saving} onChange={e => { edit(e.target.value); setConfirmSuggestions(false); setCheck(undefined); }} />
      {current?.error && <div className="structured-error" role="alert">{current.error}</div>}
      {text.trim() && !current && <small role="status">正在校验…</small>}
      {preview && <section className="structured-preview" aria-label="录入预览">
        <h3>{preview.existing ? "补充已有论文" : "新建论文"} · {preview.title}</h3>
        <p>{preview.existing ? "保留档案中已填写的内容，补齐空缺字段。" : "确认后将创建论文档案。"}
          {preview.knowledge > 0 && ` 新增 ${preview.knowledge} 条科研知识。`}
          {preview.resultCount > 0 && ` 新建一份作者原始实验，包含 ${preview.resultCount} 条结果。`}</p>
        {!!preview.resources.length && <details><summary>会议、数据集与指标（{preview.resources.length}）</summary>
          <Paged>{preview.resources.map((r, i) => <p key={i}>{r.reused ? "复用" : "新建"}{names[r.type]} · {r.name}</p>)}</Paged>
        </details>}
        {!!preview.suggestions.length && <div>
          <h4>建议关联</h4>
          <Paged>{preview.suggestions.map((s, i) => <p key={i}>{s.label} · {s.name}（{s.status}）{s.reason && <small>{s.reason}</small>}</p>)}</Paged>
          {preview.suggestions.some(s => s.available) && <label><input type="checkbox" checked={confirmSuggestions}
            onChange={e => setConfirmSuggestions(e.target.checked)} /> 同时建立上面可确认的关联</label>}
        </div>}
        {!!preview.pending.length && <details><summary>待核实（{preview.pending.length}）</summary>
          <Paged>{preview.pending.map((s, i) => <p key={i}>{s}</p>)}</Paged></details>}
      </section>}
    </div>
    <footer><button disabled={saving} onClick={close}>取消</button>
      <button className="primary" disabled={!preview || saving} onClick={submit}>{saving ? "正在录入…" : "确认录入"}</button></footer>
  </Modal>;
}
