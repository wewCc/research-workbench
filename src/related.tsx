import { Paged } from "./pagination";
import { Choice } from "./choice";
import { knowledgeKinds } from "./references";
import { useState } from "react";
import { Data, RecordItem, Empty, neighbors, plain, useUI } from "./base";
export function RelatedPanel({ r }: { r: RecordItem }) {
  const u = useUI(),
    [q, query] = useState(""),
    [tag, select] = useState(""),
    [kind, setKind] = useState(""),
    [showCandidates, show] = useState(false);
  const tags = u.rows.filter((x) => x.type === "tag"),
    mine = new Set(
      neighbors(u.s, r.id)
        .filter((x) => x.rec.type === "tag")
        .map((x) => x.rec.id),
    ),
    linked = new Set(neighbors(u.s, r.id).map((x) => x.rec.id));
  const records = u.rows
    .filter(
      (x) =>
        x.id !== r.id && ["knowledge", "experiment", "paper"].includes(x.type),
    )
    .map((x) => {
      const refs = neighbors(u.s, x.id);
      const shared = refs
        .filter((v) => v.rec.type === "tag" && mine.has(v.rec.id))
        .map((v) => v.rec.title);
      return { x, shared, refs };
    })
    .filter(
      ({ x, refs, shared }) =>
        (!tag || refs.some((v) => v.rec.id === tag)) &&
        (!kind || x.data.kind === kind || x.data.source === kind) &&
        (!q ||
          (x.title + " " + plain(x.data))
            .toLowerCase()
            .includes(q.toLowerCase())) &&
        (!showCandidates ||
          (shared.length &&
            !linked.has(x.id) &&
            !u.s.dismissed.includes([x.id, r.id].sort().join("|")))),
    );
  return (
    <details>
      <summary>相关科研知识与实验依据</summary>
      <div className="listbar">
        <input
          placeholder="检索已有科研记录"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <Choice label="标签筛选" value={tag} onPick={(key) => select(key)}>
          <option value="">全部标签</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </Choice>
        <Choice label="来源类型" value={kind} onPick={(key) => setKind(key)}>
          <option value="">全部来源类型</option>
          {[
            ...knowledgeKinds,
            "作者原始结果",
            "个人论文复现",
            "个人想法实验",
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Choice>
        <label>
          <input
            type="checkbox"
            checked={showCandidates}
            onChange={(e) => show(e.target.checked)}
          />
          仅看标签匹配候选
        </label>
      </div>
      {!records.length && <Empty>当前条件没有匹配记录</Empty>}
      <Paged reset={JSON.stringify([q, tag, kind, showCandidates])}>
        {records.map(({ x, shared }) => (
          <div key={x.id} className="line">
            <button
              className="text"
              onClick={() => u.go({ page: "detail", id: x.id })}
            >
              {x.title}
            </button>
            <small>
              {shared.length
                ? "共同标签：" + shared.join("、")
                : x.data.source || x.data.kind}
            </small>
            {!linked.has(x.id) && (
              <button
                onClick={() =>
                  u.act("link", {
                    a: r.id,
                    b: x.id,
                    kind: "关联",
                    reason: shared.length
                      ? "已确认共同标签：" + shared.join("、")
                      : "手动选择",
                  })
                }
              >
                确认关联
              </button>
            )}
            {showCandidates && (
              <button onClick={() => u.act("dismiss", { a: r.id, b: x.id })}>
                拒绝
              </button>
            )}
          </div>
        ))}
      </Paged>
    </details>
  );
}
