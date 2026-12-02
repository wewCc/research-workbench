import type { Edge, RecordItem } from "./base";

export const facets = ["研究问题", "创新点", "优点", "局限性", "缺点"];
export const splitTerms = (s: string | string[] | undefined) =>
  (Array.isArray(s) ? s : String(s || "").split(/[、,，;；\n]/)).map(w => w.trim()).filter(Boolean);

export function researchTerms(rows: RecordItem[], edges: Edge[], source: string) {
  const entries: { label: string; id: string }[] = [];
  const byId = new Map(rows.map(r => [r.id, r]));
  const tags = new Map<string, Set<string>>();
  for (const e of edges) {
    for (const [from,to] of [[e.a,e.b],[e.b,e.a]]) {
      const t = byId.get(to);
      if (t && ["tag","direction","category"].includes(t.type)) {
        if (!tags.has(from)) tags.set(from,new Set());
        tags.get(from)!.add(t.title);
      }
    }
  }
  for (const r of rows) {
    const terms = new Set<string>();
    if (r.type === "knowledge" && facets.includes(r.data.kind) && (source === "全部" || r.data.kind === source)) {
      for (const t of tags.get(r.id) || []) terms.add(t);
      // A complete recorded statement is more useful than isolated words when it has no topic labels.
      if (!terms.size) terms.add(r.title);
    } else if (r.type === "paper") {
      if (source === "全部" || source === "论文关键词")
        for (const t of splitTerms(r.data.keywords)) terms.add(t);
      if (source === "全部" || source === "阅读主题")
        for (const t of tags.get(r.id) || []) terms.add(t);
    }
    for (const label of terms) entries.push({label,id:r.id});
  }
  return entries;
}
