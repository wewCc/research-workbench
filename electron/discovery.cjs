const adapters = {
  arxiv(query) {
    const u = new URL("https://export.arxiv.org/api/query");
    u.search = new URLSearchParams({
      search_query: 'all:"' + query.replace(/"/g, "") + '"',
      sortBy: "submittedDate",
      sortOrder: "descending",
      max_results: "20",
    });
    return u;
  },
  huggingface(query) {
    const u = new URL("https://huggingface.co/api/papers/search");
    u.search = new URLSearchParams({ q: query, limit: "25" });
    return u;
  },
};
const cache = new Map();
let lastRequest = 0;
async function search({ query, sources }, request) {
  const q = String(query || "")
    .trim()
    .slice(0, 300);
  if (
    !q ||
    !Array.isArray(sources) ||
    !sources.length ||
    sources.some((s) => !Object.hasOwn(adapters, s))
  )
    throw Error("请选择来源并输入关键词。");
  const key = JSON.stringify([q, sources]);
  const old = cache.get(key);
  if (old && Date.now() - old.at < 60000) return old.data;
  if (Date.now() - lastRequest < 3000)
    throw Error("两次在线检索请间隔至少 3 秒。");
  lastRequest = Date.now();
  const data = await Promise.all(
    [...new Set(sources)].map(async (source) => {
      try {
        const r = await request(adapters[source](q).href, {
          signal: AbortSignal.timeout(18000),
        });
        if (!r.ok) throw Error("HTTP " + r.status);
        return {
          source,
          body: source === "arxiv" ? await r.text() : await r.json(),
        };
      } catch (e) {
        return { source, error: e.message || "请求失败" };
      }
    }),
  );
  if (data.every((r) => !r.error)) {
    if (cache.size > 30) cache.clear();
    cache.set(key, { at: Date.now(), data });
  }
  return data;
}
module.exports = { search };
