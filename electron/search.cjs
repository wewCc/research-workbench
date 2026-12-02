const fs = require("node:fs");
const skip = new Set([
  "id",
  "target",
  "files",
  "src",
  "preview",
  "graph",
  "viewport",
  "attrs",
  "versions",
  "framework",
  "elements",
  "primaryPaper",
  "key",
  "type",
  "segments",
  "color",
  "backgroundColor",
]);
function textOf(v, parts = []) {
  if (v == null) return parts;
  if (typeof v === "string") {
    if (!v.startsWith("data:image/") && !/^[a-f0-9]{64}\./.test(v))
      parts.push(v);
    return parts;
  }
  if (typeof v !== "object") return parts;
  if (v.attrs?.latex) parts.push(String(v.attrs.latex));
  for (const [k, x] of Object.entries(v)) if (!skip.has(k)) textOf(x, parts);
  return parts;
}
function init(store) {
  store.db.exec(
    "CREATE VIRTUAL TABLE IF NOT EXISTS local_search USING fts5(id UNINDEXED,content,tokenize='trigram'); CREATE TABLE IF NOT EXISTS search_stamp(id TEXT PRIMARY KEY,stamp TEXT NOT NULL); CREATE TRIGGER IF NOT EXISTS invalidate_search AFTER UPDATE ON entities BEGIN DELETE FROM search_stamp WHERE id=NEW.id; END",
  );
}
function build(store, rec, stamp) {
  const parts = [
    rec.title,
    rec.created.slice(0, 10),
    rec.updated.slice(0, 10),
    ...textOf(rec.data),
  ];
  for (const file of rec.data.attachments || [])
    if (file.key.endsWith(".ipynb") && store.enabled("notebook")) {
      try {
        const nb = JSON.parse(fs.readFileSync(store.file(file.key), "utf8"));
        for (const c of nb.cells)
          parts.push(
            Array.isArray(c.source)
              ? c.source.join("")
              : String(c.source || ""),
          );
      } catch {
        /* The attachment viewer reports missing or unreadable files. */
      }
    }
  store.db.prepare("DELETE FROM local_search WHERE id=?").run(rec.id);
  store.db
    .prepare("INSERT INTO local_search VALUES(?,?)")
    .run(rec.id, parts.join(" "));
  store.db
    .prepare("INSERT OR REPLACE INTO search_stamp VALUES(?,?)")
    .run(rec.id, stamp);
}
function search(store, query) {
  const q = String(query || "")
    .trim()
    .slice(0, 512);
  if (!q) return [];
  init(store);
  store.transaction(() => {
    store.db.exec(
      "DELETE FROM local_search WHERE id NOT IN (SELECT id FROM entities); DELETE FROM search_stamp WHERE id NOT IN (SELECT id FROM entities)",
    );
    for (const rec of store.db
      .prepare(
        "SELECT e.id,e.updated,e.type,s.stamp FROM entities e LEFT JOIN search_stamp s ON s.id=e.id WHERE e.deleted IS NULL",
      )
      .all()) {
      if (!store.enabled(rec.type)) continue;
      const stamp =
        rec.updated +
        ":" +
        (rec.type === "experiment" && store.enabled("notebook"));
      if (rec.stamp !== stamp) build(store, store.record(rec.id), stamp);
    }
  });
  const rows =
    [...q].length >= 3
      ? store.db
          .prepare(
            "SELECT id,content FROM local_search WHERE local_search MATCH ?",
          )
          .all('"' + q.replaceAll('"', '""') + '"')
      : store.db
          .prepare(
            "SELECT id,content FROM local_search WHERE instr(lower(content),lower(?))>0",
          )
          .all(q);
  return rows.flatMap((row) => {
    const r = store.db
      .prepare("SELECT type,deleted FROM entities WHERE id=?")
      .get(row.id);
    if (!r || r.deleted || !store.enabled(r.type)) return [];
    const start = Math.max(
      0,
      row.content.toLowerCase().indexOf(q.toLowerCase()) - 24,
    );
    return [{ id: row.id, snippet: row.content.slice(start, start + 150) }];
  });
}
module.exports = { search };
