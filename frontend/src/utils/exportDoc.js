import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ImageRun,
  PageBreak as DocxPageBreak,
  BorderStyle,
} from "docx";
import { jsPDF } from "jspdf";

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileName(title, ext) {
  const clean = String(title || "document")
    .trim()
    .replace(/[^a-zA-Z0-9 _-]+/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return `${clean || "document"}.${ext}`;
}

function mapAlign(align) {
  switch (align) {
    case "center":
      return AlignmentType.CENTER;
    case "right":
      return AlignmentType.RIGHT;
    case "justify":
      return AlignmentType.JUSTIFIED;
    default:
      return AlignmentType.LEFT;
  }
}

function buildTextRuns(inlineNodes = []) {
  const runs = [];
  for (const node of inlineNodes) {
    if (node.type === "hardBreak") {
      runs.push(new TextRun({ break: 1 }));
      continue;
    }
    if (node.type !== "text") continue;
    const marks = node.marks || [];
    let bold = false;
    let italics = false;
    let underline = undefined;
    let strike = false;
    let color = undefined;
    let font = undefined;

    for (const m of marks) {
      if (m.type === "bold") bold = true;
      if (m.type === "italic") italics = true;
      if (m.type === "underline") underline = {};
      if (m.type === "strike") strike = true;
      if (m.type === "textStyle") {
        if (m.attrs?.color && /^#[0-9a-f]{6}$/i.test(m.attrs.color)) {
          color = m.attrs.color.replace("#", "");
        }
        if (m.attrs?.fontFamily) {
          font = m.attrs.fontFamily;
        }
      }
    }

    runs.push(
      new TextRun({
        text: node.text || "",
        bold,
        italics,
        underline,
        strike,
        color,
        font,
      })
    );
  }
  return runs.length ? runs : [new TextRun("")];
}

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function mapNodesToDocxChildren(nodes = []) {
  const out = [];
  for (const node of nodes) {
    if (node.type === "pageBreak") {
      out.push(new Paragraph({ children: [new DocxPageBreak()] }));
    } else if (node.type === "horizontalRule") {
      out.push(
        new Paragraph({
          border: { bottom: { color: "CCCCCC", space: 1, style: BorderStyle.SINGLE, size: 6 } },
          spacing: { before: 120, after: 120 },
        })
      );
    } else if (node.type === "blockquote") {
      const inner = node.content?.[0];
      out.push(
        new Paragraph({
          indent: { left: 480 },
          border: { left: { color: "4B3FD1", space: 8, style: BorderStyle.SINGLE, size: 12 } },
          children: buildTextRuns(inner?.content),
          spacing: { before: 100, after: 120 },
        })
      );
    } else if (node.type === "heading") {
      const level =
        node.attrs?.level === 1
          ? HeadingLevel.HEADING_1
          : node.attrs?.level === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;
      out.push(
        new Paragraph({
          heading: level,
          alignment: mapAlign(node.attrs?.textAlign),
          children: buildTextRuns(node.content),
          spacing: { before: 200, after: 100 },
        })
      );
    } else if (node.type === "paragraph") {
      out.push(
        new Paragraph({
          alignment: mapAlign(node.attrs?.textAlign),
          children: buildTextRuns(node.content),
          spacing: { after: 120 },
        })
      );
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      (node.content || []).forEach((item, idx) => {
        const prefix = node.type === "orderedList" ? `${idx + 1}. ` : "• ";
        const firstPara = item.content?.[0];
        out.push(
          new Paragraph({
            children: [new TextRun({ text: prefix }), ...buildTextRuns(firstPara?.content)],
            indent: { left: 360 },
            spacing: { after: 80 },
          })
        );
      });
    } else if (node.type === "table") {
      const rows = (node.content || []).map((row) => {
        const cells = (row.content || []).map((cell) => {
          const cellParas = mapNodesToDocxChildren(cell.content || []);
          return new TableCell({
            children: cellParas.length ? cellParas : [new Paragraph("")],
          });
        });
        return new TableRow({ children: cells });
      });
      if (rows.length) {
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          })
        );
      }
    } else if (node.type === "image" && typeof node.attrs?.src === "string" && node.attrs.src.startsWith("data:image/")) {
      try {
        const bytes = dataUrlToUint8Array(node.attrs.src);
        out.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: bytes,
                transformation: { width: 320, height: 220 },
              }),
            ],
            spacing: { before: 120, after: 120 },
          })
        );
      } catch {
        // skip
      }
    } else if (node.type === "shape") {
      out.push(
        new Paragraph({
          alignment: mapAlign(node.attrs?.align),
          children: [
            new TextRun({
              text: `[Shape: ${node.attrs?.shape || "shape"} (${node.attrs?.color || "#4b3fd1"})]`,
              italics: true,
              color: (node.attrs?.color || "#4b3fd1").replace("#", ""),
            }),
          ],
          spacing: { before: 100, after: 100 },
        })
      );
    }
  }
  return out;
}

export async function exportToDocx(title, docJson) {
  const children = mapNodesToDocxChildren(docJson?.content || []);
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: children.length ? children : [new Paragraph("")],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, safeFileName(title, "docx"));
}

function hexToRgb(hex) {
  const clean = (hex || "#111827").replace("#", "");
  if (clean.length !== 6) return [17, 24, 39];
  return [
    parseInt(clean.slice(0, 2), 16) || 17,
    parseInt(clean.slice(2, 4), 16) || 24,
    parseInt(clean.slice(4, 6), 16) || 39,
  ];
}

function mapPdfFont(fontFamily) {
  const f = (fontFamily || "").toLowerCase();
  if (f.includes("courier") || f.includes("mono")) return "courier";
  if (f.includes("arial") || f.includes("helvetica") || f.includes("verdana") || f.includes("sans") || f.includes("inter") || f.includes("roboto")) {
    return "helvetica";
  }
  return "times";
}

export async function exportToPdf(title, docJson) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 56;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }
  };

  const renderNode = (node) => {
    if (node.type === "pageBreak") {
      pdf.addPage();
      y = margin;
      return;
    }
    if (node.type === "horizontalRule") {
      ensureSpace(18);
      pdf.setDrawColor(190, 196, 206);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 16;
      return;
    }
    if (node.type === "blockquote") {
      const text = (node.content?.[0]?.content || []).map((c) => c.text || "").join("");
      pdf.setFont("times", "italic");
      pdf.setFontSize(11.5);
      pdf.setTextColor(75, 63, 209);
      const lines = pdf.splitTextToSize(text, maxWidth - 24);
      for (const line of lines) {
        ensureSpace(17);
        pdf.text(line, margin + 18, y);
        y += 17;
      }
      y += 6;
      return;
    }
    if (node.type === "heading" || node.type === "paragraph") {
      const isHeading = node.type === "heading";
      const level = node.attrs?.level || 1;
      const fontSize = isHeading ? (level === 1 ? 20 : level === 2 ? 16 : 13) : 11.5;
      const lineHeight = fontSize * 1.45;
      const align = node.attrs?.textAlign || "left";

      let fullText = "";
      let colorHex = "#111827";
      let fontName = "times";
      let bold = isHeading;
      let italic = false;

      for (const child of node.content || []) {
        if (child.type === "text") {
          fullText += child.text || "";
          for (const m of child.marks || []) {
            if (m.type === "bold") bold = true;
            if (m.type === "italic") italic = true;
            if (m.type === "textStyle") {
              if (m.attrs?.color) colorHex = m.attrs.color;
              if (m.attrs?.fontFamily) fontName = mapPdfFont(m.attrs.fontFamily);
            }
          }
        }
      }

      const style = bold && italic ? "bolditalic" : bold ? "bold" : italic ? "italic" : "normal";
      pdf.setFont(fontName, style);
      pdf.setFontSize(fontSize);
      const [r, g, b] = hexToRgb(colorHex);
      pdf.setTextColor(r, g, b);

      if (!fullText.trim()) {
        y += lineHeight * 0.6;
        return;
      }

      const lines = pdf.splitTextToSize(fullText, maxWidth);
      for (const line of lines) {
        ensureSpace(lineHeight);
        let x = margin;
        if (align === "center") x = pageWidth / 2;
        else if (align === "right") x = pageWidth - margin;
        pdf.text(line, x, y, { align: align === "justify" ? "left" : align });
        y += lineHeight;
      }
      y += isHeading ? 8 : 6;
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      (node.content || []).forEach((item, idx) => {
        const prefix = node.type === "orderedList" ? `${idx + 1}. ` : "• ";
        const text = (item.content?.[0]?.content || []).map((c) => c.text || "").join("");
        pdf.setFont("times", "normal");
        pdf.setFontSize(11.5);
        pdf.setTextColor(17, 24, 39);
        const lines = pdf.splitTextToSize(`${prefix}${text}`, maxWidth - 18);
        for (const line of lines) {
          ensureSpace(17);
          pdf.text(line, margin + 14, y);
          y += 17;
        }
      });
      y += 6;
    } else if (node.type === "table") {
      for (const row of node.content || []) {
        const cells = (row.content || []).map((cell) =>
          (cell.content || [])
            .flatMap((p) => p.content || [])
            .map((t) => t.text || "")
            .join(" ")
        );
        const colW = maxWidth / Math.max(cells.length, 1);
        ensureSpace(24);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10);
        pdf.setTextColor(17, 24, 39);
        cells.forEach((txt, i) => {
          pdf.rect(margin + i * colW, y - 12, colW, 20);
          pdf.text(String(txt).slice(0, 35), margin + i * colW + 4, y + 2);
        });
        y += 20;
      }
      y += 8;
    } else if (node.type === "image" && typeof node.attrs?.src === "string" && node.attrs.src.startsWith("data:image/")) {
      try {
        ensureSpace(180);
        const fmt = node.attrs.src.includes("image/png") ? "PNG" : "JPEG";
        pdf.addImage(node.attrs.src, fmt, margin, y, 240, 160);
        y += 172;
      } catch {
        // ignore
      }
    } else if (node.type === "shape") {
      ensureSpace(60);
      const [r, g, b] = hexToRgb(node.attrs?.color || "#4b3fd1");
      pdf.setFillColor(r, g, b);
      const shape = node.attrs?.shape || "rectangle";
      const cx = pageWidth / 2;
      if (shape === "circle") {
        pdf.circle(cx, y + 24, 22, "F");
      } else if (shape === "triangle") {
        pdf.triangle(cx, y + 4, cx + 24, y + 46, cx - 24, y + 46, "F");
      } else {
        pdf.rect(cx - 28, y + 6, 56, 36, "F");
      }
      y += 58;
    }
  };

  for (const node of docJson?.content || []) {
    renderNode(node);
  }

  pdf.save(safeFileName(title, "pdf"));
}
