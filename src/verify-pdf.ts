import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api } from "./base";
export async function verifyPdf(token: string) {
  GlobalWorkerOptions.workerSrc = worker;
  const job = getDocument({
    data: new Uint8Array(await api.previewPaper(token)),
    isEvalSupported: false,
  });
  try {
    const pdf = await job.promise;
    await pdf.getPage(1);
  } catch (e) {
    throw Error("PDF 无法读取（可能已加密或损坏）：" + String(e));
  } finally {
    await job.destroy();
  }
}
