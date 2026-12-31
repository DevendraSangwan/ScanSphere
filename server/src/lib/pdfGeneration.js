import { existsSync } from "node:fs";
import PDFDocument from "pdfkit";

const devanagariFont = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf";

export function renderPdf(content) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", margin: 56, bufferPages: true, info: { Title: content.title } });
    const chunks = [];
    document.on("data", chunk => chunks.push(chunk));
    document.on("error", reject);
    document.on("end", () => resolve(Buffer.concat(chunks)));

    document.font(existsSync(devanagariFont) ? devanagariFont : "Helvetica");
    document.fillColor("#172033").fontSize(25).text(content.title, { align: "left" });
    if (content.subtitle) {
      document.moveDown(0.5).fillColor("#68738a").fontSize(12).text(content.subtitle);
    }
    document.moveDown(1.2);

    for (const section of content.sections) {
      if (section.heading) {
        document.fillColor("#3844a5").fontSize(16).text(section.heading, { keepWithNext: true });
        document.moveDown(0.35);
      }
      if (section.body) {
        document.fillColor("#263247").fontSize(11).text(section.body, { lineGap: 4, paragraphGap: 5 });
        document.moveDown(0.35);
      }
      for (const bullet of section.bullets) {
        document.fillColor("#263247").fontSize(11).text(`•  ${bullet}`, {
          indent: 12,
          hanging: 4,
          lineGap: 3
        });
      }
      document.moveDown(0.9);
    }

    const pages = document.bufferedPageRange();
    for (let index = pages.start; index < pages.start + pages.count; index += 1) {
      document.switchToPage(index);
      document.fillColor("#8b93a7").fontSize(8).text(
        `${content.title}  ·  ${index - pages.start + 1}`,
        56,
        document.page.height - 38,
        { width: document.page.width - 112, align: "right" }
      );
    }
    document.end();
  });
}
