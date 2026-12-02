import { Data } from "./base";
export function parseDiscovery(results: Data[], query: string) {
  const hits: Data[] = [],
    errors: string[] = [];
  for (const r of results) {
    const platform = r.source === "arxiv" ? "arXiv" : "Hugging Face Papers";
    if (r.error) {
      errors.push(platform + "：" + r.error);
      continue;
    }
    try {
      if (r.source === "arxiv") {
        const xml = new DOMParser().parseFromString(r.body, "text/xml");
        if (
          xml.querySelector("parsererror") ||
          xml.documentElement.localName !== "feed"
        )
          throw Error("响应格式无效");
        for (const e of Array.from(xml.getElementsByTagName("entry"))) {
          const get = (tag: string) =>
            e.getElementsByTagName(tag)[0]?.textContent?.trim() || "";
          hits.push({
            platform,
            title: get("title").replace(/\s+/g, " "),
            url: get("id").replace(/^http:/, "https:"),
            date: get("published").slice(0, 10),
            summary: get("summary"),
            authors: Array.from(e.getElementsByTagName("author"))
              .map((a) => a.getElementsByTagName("name")[0]?.textContent || "")
              .join(", "),
          });
        }
      } else
        for (const { paper: p } of r.body) {
          if (p?.id)
            hits.push({
              platform,
              title: p.title.replace(/\s+/g, " "),
              url: "https://arxiv.org/abs/" + p.id,
              date: p.publishedAt?.slice(0, 10) || "",
              summary: p.summary || "",
              authors: (p.authors || []).map((a: Data) => a.name).join(", "),
            });
        }
    } catch (e) {
      errors.push(platform + "：" + String(e));
    }
  }
  const words = query.trim().toLowerCase().split(/\s+/),
    ids = new Set(),
    titles = new Set();
  const papers = hits
    .filter(
      (p) =>
        /^https:\/\/arxiv\.org\/abs\//.test(p.url) &&
        words.every((w) =>
          (p.title + " " + p.summary).toLowerCase().includes(w),
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((p) => {
      const id = p.url.replace(/v\d+$/, ""),
        name = p.title.trim().toLowerCase().replace(/\s+/g, " ");
      if (ids.has(id) || titles.has(name)) return false;
      ids.add(id);
      titles.add(name);
      return true;
    });
  return { papers, errors };
}
