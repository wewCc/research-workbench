import { Pager, PAGE_SIZE, usePage } from "./pagination";
import { Data, RecordItem, useUI } from "./base";
export function ResourceResults({ r }: { r: RecordItem }) {
  const u = useUI();
  const hits = u.rows
    .filter((x) => x.type === "experiment")
    .flatMap((exp) =>
      (exp.data.results || [])
        .filter((v: Data) => v.datasetId === r.id || v.metricId === r.id)
        .map((v: Data) => ({ exp, v })),
    );
  const page = usePage(hits.length, r.id);
  if (!hits.length) return null;
  const groups = new Map<RecordItem, Data[]>();
  for (const { exp, v } of hits.slice(page.start, page.start + PAGE_SIZE)) {
    const group = groups.get(exp);
    if (group) group.push(v);
    else groups.set(exp, [v]);
  }
  const label = (id: string, fallback = "") =>
    u.rows.find((x) => x.id === id)?.title || fallback;
  return (
    <section className="resource-results">
      <h2>实际使用此资源的评测</h2>
      {[...groups].map(([exp, rows]) => <section key={exp.id} className="evaluation-group">
        <header>
          <small>{exp.data.source}</small>
          <h3><button className="text" onClick={() => u.go({ page: "detail", id: exp.id })}>{exp.title}</button></h3>
        </header>
        <div className="evaluation-scroll" role="region" aria-label={exp.title + "评测数据"} tabIndex={0}>
        <table aria-label={exp.title}>
        <thead>
          <tr>
            {["数据集", "指标", "结果", "方法与评测口径"].map(
              (t) => (
                <th key={t}>{t}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
            {rows.map((v, i) => (
              <tr key={i}>
                <td>{label(v.datasetId)}</td>
                <td>{label(v.metricId, v.metricName)}</td>
                <td>{v.value === "" || v.value == null ? "未测" : v.value}</td>
                <td>
                  <strong>{v.method}</strong>
                  {v.protocol && <p>{v.protocol}</p>}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      </div></section>)}
      <Pager page={page} />
    </section>
  );
}
