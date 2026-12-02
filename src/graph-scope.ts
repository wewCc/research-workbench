import { names, type Edge, type RecordItem } from "./base";
import { knowledgeKinds } from "./references";

const graphKinds = ["paper", "direction", "tag", "knowledge", "idea", "experiment", "dataset", "metric", "category"];
const kindName = (type: string) => type === "paper" ? "论文" : names[type];
export const graphFilters = ["全部类型", "论文与方向", ...graphKinds.map(kindName), ...knowledgeKinds];

export const groups: Record<string, string[]> = {
  综合图谱: graphKinds,
  论文关联图: ["paper"],
  论文与方向: ["paper", "direction", "knowledge", "category"],
  局限性与创新点: ["paper", "knowledge", "category"],
  数据集图谱: ["dataset", "experiment", "paper"],
  指标图谱: ["metric", "experiment", "paper", "dataset"],
  想法与实验: ["idea", "experiment", "knowledge", "paper"],
};
const topicSources: Record<string, string[]> = {
  论文关联图: ["paper"], 论文与方向: ["paper", "direction"],
  数据集图谱: ["dataset"], 指标图谱: ["metric"], 想法与实验: ["idea", "experiment"],
};
export function graphScope(rows: RecordItem[], mode: string, filter: string) {
  const topic = mode === "综合图谱" && filter === "论文与方向" ? filter : mode;
  const allowed = groups[topic] || [];
  const records = rows.filter(r => allowed.includes(r.type));
  const kinds = topicSources[topic];
  let sources = records;
  let label = "全部来源";
  if (topic === "局限性与创新点") {
    sources = records.filter(r => r.type === "knowledge" && ["局限性", "创新点"].includes(r.data.kind));
    label = "全部局限性与创新点";
  } else if (kinds) {
    sources = records.filter(r => kinds.includes(r.type));
    label = "全部" + (kinds.length === 1 ? kindName(kinds[0]) : topic);
  } else if (topic === "综合图谱" && filter !== "全部类型") {
    sources = records.filter(r => kindName(r.type) === filter || (r.type === "knowledge" && r.data.kind === filter));
    label = "全部" + filter;
  }
  return { records, sources, label };
}

export function validScope(value: string, sources: RecordItem[]) {
  if (!value) return "";
  const allowed = new Set(sources.map(r => r.id));
  for (const r of sources) if (r.type === "paper" && r.data.folder) allowed.add("dir:" + r.data.folder);
  const selected = (JSON.parse(value) as string[]).filter(id => allowed.has(id));
  return selected.length ? JSON.stringify(selected) : "";
}

// Paper projections use a shared topic as a single visible paper-to-paper hop.
export function paperTopics(rows: RecordItem[], edges: Edge[]) {
  const byId = new Map(rows.map(r => [r.id, r]));
  const terms = new Map<string, Set<string>>();
  const categories = new Map<string, Set<string>>();
  function add(map: Map<string, Set<string>>, id: string, term: string) {
    if (!map.has(id)) map.set(id, new Set());
    map.get(id)!.add(term);
  }
  for (const e of edges) {
    if (e.kind !== "分类") continue;
    for (const [a,b] of [[e.a,e.b],[e.b,e.a]])
      if (byId.get(a)?.type === "knowledge" && byId.get(b)?.type === "category") add(categories,a,b);
  }
  for (const e of edges) {
    for (const [a,b] of [[e.a,e.b],[e.b,e.a]]) {
      if (byId.get(a)?.type !== "paper") continue;
      if (["tag","direction","category"].includes(byId.get(b)?.type || "")) add(terms,a,b);
      for (const term of categories.get(b) || []) add(terms,a,term);
    }
  }
  return terms;
}

export function graphNeighborhood(scope: ReturnType<typeof graphScope>, center: string, depth: number,
  edges: Edge[], resultEdges: {source:string;target:string}[], topics: Map<string, Set<string>>) {
  const selected = new Set<string>(center ? JSON.parse(center) : []);
  const seeds = scope.sources.filter(r => !selected.size || selected.has(r.id) ||
    (r.type === "paper" && selected.has("dir:" + r.data.folder)));
  const focused = !!selected.size || scope.sources !== scope.records;
  const seedIds = new Set(focused ? seeds.map(r => r.id) : []);
  if (!focused) return { nodes:scope.records.slice(0,140), truncated:scope.records.length > 140, seedIds };
  const byId = new Map(scope.records.map(r => [r.id,r]));
  const adjacent = new Map<string,Set<string>>();
  function connect(a:string,b:string) {
    if (!byId.has(a) || !byId.has(b)) return;
    if (!adjacent.has(a)) adjacent.set(a,new Set());
    if (!adjacent.has(b)) adjacent.set(b,new Set());
    adjacent.get(a)!.add(b); adjacent.get(b)!.add(a);
  }
  for (const {a,b} of edges) connect(a,b);
  for (const {source,target} of resultEdges) connect(source,target);
  const papersByTerm = new Map<string,string[]>();
  for (const [paper,terms] of topics) for (const term of terms) {
    if (!papersByTerm.has(term)) papersByTerm.set(term,[]);
    papersByTerm.get(term)!.push(paper);
  }
  const seen = new Set(seedIds), expandedTerms = new Set<string>();
  let frontier = [...seedIds];
  for (let hop = 0; hop < depth && frontier.length; hop++) {
    const next: string[] = [];
    function visit(id:string) {
      if (!seen.has(id)) { seen.add(id); next.push(id); }
    }
    for (const id of frontier) {
      for (const other of adjacent.get(id) || []) visit(other);
      for (const term of topics.get(id) || []) {
        if (expandedTerms.has(term)) continue;
        expandedTerms.add(term);
        for (const other of papersByTerm.get(term) || []) visit(other);
      }
    }
    frontier = next;
  }
  return {nodes:[...seen].slice(0,140).map(id => byId.get(id)!), truncated:seen.size>140, seedIds};
}
