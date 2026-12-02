import { Choice } from "./choice";
import { useState, useRef, useEffect } from "react";
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  PDFViewer,
  EventBus,
  PDFLinkService,
  PDFFindController,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";
import { api, Data, Header, RecordItem, useUI } from "./base";
import { Rich } from "./editor";
import { Importer, quickKnowledge } from "./records";
import { Maximize, Minimize } from "lucide-react";
pdfjs.GlobalWorkerOptions.workerSrc = worker;
function Pdf({
  p,
  lang,
  split,
  preview,
  startPage,
  onPage,
  onMode,
}: {
  p: RecordItem;
  lang: string;
  split: boolean;
  preview: boolean;
  startPage?: number;
  onPage: (page: number) => void;
  onMode: (x: boolean) => void;
}) {
  const u = useUI(),
    container = useRef<HTMLDivElement>(null),
    viewer = useRef<PDFViewer | null>(null),
    bus = useRef<EventBus | null>(null);
  const [page, setPage] = useState(1),
    [total, count] = useState(0),
    [error, err] = useState(""),
    [find, query] = useState(""),
    [matches, setMatches] = useState(""),
    [zoom, setZoom] = useState("page-width");
  const mode = useRef(split);
  mode.current = split;
  const save = useRef<() => void>(() => {});
  useEffect(() => {
    save.current();
  }, [split]);
  useEffect(() => {
    let disposed = false,
      ready = false,
      job: pdfjs.PDFDocumentLoadingTask | undefined,
      timer: ReturnType<typeof setTimeout>,
      last = "",
      v: PDFViewer | undefined;
    const c = container.current!;
    const resize = new ResizeObserver(() => {
      if (
        ready &&
        v &&
        ["page-width", "page-fit"].includes(v.currentScaleValue)
      )
        v.currentScaleValue = v.currentScaleValue;
    });
    resize.observe(c);
    const ev = new EventBus();
    bus.current = ev;
    const persist = () => {
      if (preview || !ready || !v) return;
      const pageNode = v.getPageView(v.currentPageNumber - 1)?.div;
      const pos = {
        page: v.currentPageNumber,
        top: c.scrollTop,
        left: c.scrollLeft,
        offset: pageNode
          ? (c.scrollTop - pageNode.offsetTop) /
            Math.max(1, pageNode.offsetHeight)
          : 0,
        scale: v.currentScaleValue,
        split: mode.current,
      };
      const sig = JSON.stringify(pos);
      if (sig !== last) {
        last = sig;
        api
          .position({ key: p.id, lang, pos })
          .catch((e) => u.notice(String(e)));
      }
    };
    save.current = persist;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(persist, 160);
    };
    async function load() {
      const [bytes, saved] = await Promise.all([
        api.readFile(p.data.files[lang]),
        api.position({ key: p.id, lang }),
      ]);
      if (disposed) return;
      job = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        useSystemFonts: true,
        cMapUrl: new URL("./pdf-assets/cmaps/", document.baseURI).href,
        cMapPacked: true,
        standardFontDataUrl: new URL(
          "./pdf-assets/standard_fonts/",
          document.baseURI,
        ).href,
      });
      const doc = await job.promise;
      if (disposed) return;
      const linkService = new PDFLinkService({ eventBus: ev }),
        finder = new PDFFindController({ eventBus: ev, linkService });
      v = new PDFViewer({
        container: c,
        viewer: c.firstElementChild as HTMLDivElement,
        eventBus: ev,
        findController: finder,
        linkService,
        annotationMode: 0,
        textLayerMode: 1,
      });
      viewer.current = v;
      linkService.setViewer(v);
      linkService.setDocument(doc);
      ev.on("pagesinit", () => {
        if (!v) return;
        v.currentScaleValue = saved?.scale || "page-width";
        setZoom(v.currentScaleValue);
        v.currentPageNumber = Math.min(
          startPage || saved?.page || 1,
          doc.numPages,
        );
        onPage(v.currentPageNumber);
        if (startPage && startPage > doc.numPages)
          u.notice(
            "记录的页码超出此 PDF 的 " + doc.numPages + " 页，已定位到末页。",
          );
        if (saved && !preview) onMode(saved.split !== false);
      });
      ev.on("pagesloaded", () => {
        requestAnimationFrame(() => {
          if (disposed) return;
          if (startPage && v) {
            v.scrollPageIntoView({
              pageNumber: Math.min(startPage, doc.numPages),
            });
          } else if (saved && v) {
            const pageNode = v.getPageView(
              Math.min(doc.numPages, saved.page || 1) - 1,
            )?.div;
            c.scrollTop =
              pageNode && Number.isFinite(saved.offset)
                ? pageNode.offsetTop + saved.offset * pageNode.offsetHeight
                : saved.top;
            c.scrollLeft = saved.left;
          }
          ready = true;
        });
      });
      ev.on("pagechanging", (e: Data) => {
        setPage(e.pageNumber);
        onPage(e.pageNumber);
      });
      ev.on("updatefindmatchescount", (e: Data) =>
        setMatches("匹配 " + e.matchesCount.total + " 处"),
      );
      ev.on("updatefindcontrolstate", (e: Data) => {
        if (e.state === 1) setMatches("未找到匹配文字（扫描件可能没有文本层）");
      });
      count(doc.numPages);
      v.setDocument(doc);
      finder.setDocument(doc);
      c.addEventListener("scroll", changed);
      window.addEventListener("beforeunload", persist);
    }
    load().catch((e) => {
      if (!disposed) err("无法读取 PDF：" + e.message);
    });
    return () => {
      persist();
      disposed = true;
      resize.disconnect();
      ready = false;
      clearTimeout(timer);
      c.removeEventListener("scroll", changed);
      window.removeEventListener("beforeunload", persist);
      save.current = () => {};
      v?.setDocument(null as any);
      job?.destroy().catch(() => {});
      viewer.current = null;
    };
  }, [p.id, lang, p.data.files[lang], preview, startPage, onPage]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.ctrlKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "f" &&
        !(e.target as HTMLElement)?.closest(".tiptap")
      ) {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>('[aria-label="查找 PDF 文字"]')
          ?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function search() {
    if (!find) return;
    bus.current?.dispatch("find", {
      type: "again",
      query: find,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: false,
      matchDiacritics: false,
    });
  }
  return (
    <section className="pdfpanel">
      <div className="toolbar">
        <button
          title="上一页"
          disabled={page <= 1}
          onClick={() => (viewer.current!.currentPageNumber = page - 1)}
        >
          ‹
        </button>
        <input
          aria-label="页码"
          key={page}
          type="number"
          min="1"
          max={total}
          defaultValue={page}
          onBlur={(e) => {
            const n = Number(e.target.value);
            if (n >= 1 && n <= total) viewer.current!.currentPageNumber = n;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <small>/ {total}</small>
        <button
          title="下一页"
          disabled={page >= total}
          onClick={() => (viewer.current!.currentPageNumber = page + 1)}
        >
          ›
        </button>
        <Choice
          aria-label="缩放"
          value={zoom}
          onPick={(key) => {
            if (viewer.current) {
              viewer.current.currentScaleValue = key;
              setZoom(key);
              save.current();
            }
          }}
        >
          {[
            ["page-width", "适合宽度"],
            ["page-fit", "适合整页"],
            ["0.75", "75%"],
            ["1", "100%"],
            ["1.25", "125%"],
            ["1.5", "150%"],
            ["2", "200%"],
          ].map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Choice>
        <input
          aria-label="查找 PDF 文字"
          placeholder="查找 PDF 文字"
          value={find}
          onChange={(e) => query(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") search();
          }}
        />
        <button onClick={search}>查找</button>
      </div>
      {matches && <small>{matches}</small>}
      {error && <p role="alert">{error}</p>}
      <div className="pdfarea">
        <div ref={container} className="pdfscroll">
          <div className="pdfViewer" />
        </div>
      </div>
    </section>
  );
}
export function Reader({
  p,
  preview = false,
}: {
  p: RecordItem;
  preview?: boolean;
}) {
  const u = useUI(),
    [lang, setLang] = useState(
      u.r.pdfLang && p.data.files[u.r.pdfLang]
        ? u.r.pdfLang
        : p.data.files.en
          ? "en"
          : "zh",
    ),
    [startPage, setStartPage] = useState(u.r.pdfPage),
    [currentPage, setCurrentPage] = useState(0),
    [split, setSplit] = useState(true),
    [ratio, setRatio] = useState(56),
    [full, setFull] = useState(false),
    [importing, setImporting] = useState(false),
    [status, setStatus] = useState("已保存");
  const box = useRef<HTMLDivElement>(null),
    column = useRef<HTMLDivElement>(null),
    seq = useRef(0);
  useEffect(() => {
    const changed = () =>
      setFull(document.fullscreenElement === column.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  async function language(key: string) {
    if (key === lang) return;
    if (!p.data.files[key]) {
      if (document.fullscreenElement) await document.exitFullscreen();
      setImporting(true);
      return;
    }
    setCurrentPage(0);
    setStartPage(undefined);
    setLang(key);
  }
  useEffect(() => {
    if (!preview) api.pref({ key: "readerRecent", value: p.id });
  }, [p.id, preview]);
  function save(note: Data) {
    const n = ++seq.current;
    setStatus("保存中");
    api
      .update({ key: p.id, patch: { note }, snapshot: false })
      .then(() => {
        if (n === seq.current) setStatus("已保存");
      })
      .catch((e) => {
        setStatus("保存失败");
        u.notice(String(e));
      });
  }
  return (
    <>
      <Header title={p.title} sub="论文阅读">
        <button onClick={() => u.back()}>返回来源</button>
        <button onClick={() => setSplit(!split)}>
          {split ? "仅看论文" : "分屏笔记"}
        </button>
        {u.enabled("quickrecord") && (
          <button
            onClick={() => quickKnowledge(u, p, { page: currentPage, lang })}
          >
            快速记录
          </button>
        )}
      </Header>
      <div className="reader" ref={box}>
        <div
          ref={column}
          className="pdf-column"
          style={{ width: split ? ratio + "%" : "100%" }}
        >
          <div className="reader-controls">
            <div
              className="reader-languages"
              role="group"
              aria-label="语言版本"
            >
              {Object.entries({ en: "英文原版", zh: "中文版" }).map(
                ([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={lang === key}
                    disabled={preview && !p.data.files[key]}
                    onClick={() =>
                      language(key).catch((e) => u.notice(String(e)))
                    }
                  >
                    {p.data.files[key] ? label : "补充" + label}
                  </button>
                ),
              )}
            </div>
            <button
              onClick={() =>
                (full
                  ? document.exitFullscreen()
                  : column.current!.requestFullscreen()
                ).catch((e) => u.notice("无法切换全屏：" + e.message))
              }
            >
              {full ? <Minimize size={16} /> : <Maximize size={16} />}
              {full ? "退出全屏" : "全屏阅读"}
            </button>
          </div>
          <Pdf
            key={lang}
            p={p}
            lang={lang}
            split={split}
            preview={preview}
            startPage={startPage}
            onPage={setCurrentPage}
            onMode={setSplit}
          />
        </div>
        {split && (
          <div
            className="divider"
            aria-label="拖动调整分栏"
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.buttons === 1 && box.current) {
                const b = box.current.getBoundingClientRect();
                setRatio(
                  Math.max(
                    28,
                    Math.min(76, (100 * (e.clientX - b.left)) / b.width),
                  ),
                );
              }
            }}
          />
        )}
        <div className="notepanel" style={{ display: split ? "" : "none" }}>
          <header>
            <h3>阅读笔记</h3>
            <small>{status}</small>
          </header>
          <Rich value={p.data.note} save={save} />
        </div>
      </div>
      {importing && <Importer existing={p} close={() => setImporting(false)} />}
    </>
  );
}
