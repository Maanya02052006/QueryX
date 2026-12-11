import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ChartConfig, StatementExecutionResult } from "@/types";
import { PIE_CHART_COLORS, resolveChartData } from "@/lib/chart-utils";

export interface CapturedChartImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface GeneratePdfReportInput {
  userQuestion?: string;
  sql: string;
  statementSummary?: string;
  result: StatementExecutionResult;
  chart?: ChartConfig;
  chartElement?: HTMLElement | null;
  chartImageOverride?: CapturedChartImage | null;
  databaseName?: string | null;
  generatedAt?: Date;
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY?: number };
};

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 15;
const MARGIN_TOP = 20;
const MARGIN_BOTTOM = 18;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const MAX_Y = PAGE_HEIGHT - MARGIN_BOTTOM;

function formatReportDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )}`;
}

function formatFilenameTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(
    date.getDate()
  )}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(
    date.getSeconds()
  )}`;
}

function formatPdfCell(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [29, 78, 216];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

const DARK_TO_LIGHT_PDF_COLORS: Record<string, string> = {
  "#a1a1aa": "#5A5A62",
  "#d4d4d8": "#3F3F46",
  "#f4f4f6": "#111113",
  "#e4e4e7": "#3F3F46",
  "#27272e": "#EFEFED",
  "#363640": "#D4D4D0",
  "#141417": "#FFFFFF",
  "#3b82f6": "#1D4ED8",
};

function normalizeSvgColorsForLightPdf(svgRoot: SVGSVGElement) {
  const nodes = [svgRoot, ...Array.from(svgRoot.querySelectorAll("*"))];
  for (const node of nodes) {
    for (const attr of ["fill", "stroke"] as const) {
      const val = node.getAttribute(attr);
      if (val) {
        const mapped = DARK_TO_LIGHT_PDF_COLORS[val.trim().toLowerCase()];
        if (mapped) node.setAttribute(attr, mapped);
      }
    }
    const el = node as HTMLElement | SVGElement;
    if (el.style) {
      if (el.style.fill) {
        const mapped = DARK_TO_LIGHT_PDF_COLORS[el.style.fill.trim().toLowerCase()];
        if (mapped) el.style.fill = mapped;
      }
      if (el.style.stroke) {
        const mapped =
          DARK_TO_LIGHT_PDF_COLORS[el.style.stroke.trim().toLowerCase()];
        if (mapped) el.style.stroke = mapped;
      }
    }
  }
}

/**
 * Capture the rendered Recharts SVG inside a chart container as a crisp 2x PNG data URL.
 */
export async function captureChartElementAsPng(
  chartElement?: HTMLElement | null
): Promise<CapturedChartImage | null> {
  if (typeof window === "undefined" || !chartElement) return null;

  try {
    const svg =
      chartElement.querySelector<SVGSVGElement>("svg.recharts-surface") ??
      chartElement.querySelector<SVGSVGElement>("svg");
    if (!svg) return null;

    const rect = svg.getBoundingClientRect();
    const attrW = Number(svg.getAttribute("width")) || 0;
    const attrH = Number(svg.getAttribute("height")) || 0;
    const width = Math.round(rect.width || attrW || 640);
    const height = Math.round(rect.height || attrH || 300);
    if (width <= 0 || height <= 0) return null;

    const cloned = svg.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    cloned.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    cloned.setAttribute("width", String(width));
    cloned.setAttribute("height", String(height));
    if (!cloned.getAttribute("viewBox")) {
      cloned.setAttribute("viewBox", `0 0 ${width} ${height}`);
    }
    cloned.style.fontFamily =
      "Helvetica, Arial, ui-sans-serif, system-ui, sans-serif";
    normalizeSvgColorsForLightPdf(cloned);

    const bgRect = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect"
    );
    bgRect.setAttribute("x", "0");
    bgRect.setAttribute("y", "0");
    bgRect.setAttribute("width", "100%");
    bgRect.setAttribute("height", "100%");
    bgRect.setAttribute("fill", "#FFFFFF");
    cloned.insertBefore(bgRect, cloned.firstChild);

    const serialized = new XMLSerializer().serializeToString(cloned);
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      serialized
    )}`;

    return await new Promise<CapturedChartImage | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = 2;
          const canvas = document.createElement("canvas");
          canvas.width = width * scale;
          canvas.height = height * scale;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0, width, height);
          resolve({
            dataUrl: canvas.toDataURL("image/png"),
            width,
            height,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = svgDataUrl;
    });
  } catch {
    return null;
  }
}

/**
 * Build a multi-page, presentation-ready PDF report for a single SQL query result.
 * Strictly uses actual query results and already-generated insights; excludes all credentials.
 */
export async function buildQueryReportPdf(
  input: GeneratePdfReportInput
): Promise<jsPDF> {
  const {
    userQuestion,
    sql,
    statementSummary,
    result,
    chart,
    chartElement,
    chartImageOverride,
    databaseName,
    generatedAt = new Date(),
  } = input;

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  }) as JsPdfWithAutoTable;

  const dateLabel = formatReportDate(generatedAt);
  let cursorY = 14;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > MAX_Y) {
      doc.addPage();
      cursorY = MARGIN_TOP;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(14);
    doc.setFillColor(29, 78, 216);
    doc.rect(MARGIN_X, cursorY + 0.5, 1.4, 4.5, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 19);
    doc.text(title, MARGIN_X + 3.5, cursorY + 4.2);

    if (subtitle) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(107, 107, 115);
      const subWidth = doc.getTextWidth(subtitle);
      if (subWidth < CONTENT_WIDTH * 0.65) {
        doc.text(subtitle, PAGE_WIDTH - MARGIN_X - subWidth, cursorY + 4.2);
      } else {
        cursorY += 5.5;
        doc.text(subtitle, MARGIN_X + 3.5, cursorY + 3.5);
      }
    }

    cursorY += 8;
  };

  const drawWrappedTextBox = (
    lines: string[],
    options: {
      font: "helvetica" | "courier";
      fontSize: number;
      lineHeight: number;
      fillColor: [number, number, number];
      borderColor: [number, number, number];
      textColor: [number, number, number];
    }
  ) => {
    const padX = 4;
    const padY = 3.5;
    const { font, fontSize, lineHeight, fillColor, borderColor, textColor } =
      options;

    let idx = 0;
    while (idx < lines.length) {
      const availableHeight = MAX_Y - cursorY - padY * 2;
      let maxLinesHere = Math.floor(availableHeight / lineHeight);
      if (maxLinesHere <= 0) {
        doc.addPage();
        cursorY = MARGIN_TOP;
        maxLinesHere = Math.floor(
          (MAX_Y - cursorY - padY * 2) / lineHeight
        );
      }

      const chunk = lines.slice(idx, idx + Math.max(1, maxLinesHere));
      const boxHeight = chunk.length * lineHeight + padY * 2;

      doc.setFillColor(...fillColor);
      doc.setDrawColor(...borderColor);
      doc.setLineWidth(0.25);
      doc.roundedRect(MARGIN_X, cursorY, CONTENT_WIDTH, boxHeight, 1.5, 1.5, "FD");

      doc.setFont(font, "normal");
      doc.setFontSize(fontSize);
      doc.setTextColor(...textColor);

      let textY = cursorY + padY + fontSize * 0.35;
      for (const line of chunk) {
        doc.text(line, MARGIN_X + padX, textY);
        textY += lineHeight;
      }

      cursorY += boxHeight + 4;
      idx += chunk.length;
    }
  };

  // --- 1. Header Banner ---
  doc.setFillColor(17, 17, 19);
  doc.roundedRect(MARGIN_X, cursorY, 9, 9, 1.8, 1.8, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text("QX", MARGIN_X + 2.1, cursorY + 5.8);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(17, 17, 19);
  doc.text("QueryX Analysis Report", MARGIN_X + 12, cursorY + 4.8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(107, 107, 115);
  const subParts = [`Generated ${dateLabel}`];
  if (databaseName) {
    subParts.push(`Database: ${databaseName}`);
  }
  doc.text(subParts.join("  ·  "), MARGIN_X + 12, cursorY + 8.8);

  cursorY += 13;
  doc.setDrawColor(229, 229, 227);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, cursorY, PAGE_WIDTH - MARGIN_X, cursorY);
  cursorY += 5;

  // --- 2. Execution Metadata Strip ---
  const rowCount = result.rows?.length ?? 0;
  const rowsSummary = !result.success
    ? "Error"
    : Array.isArray(result.rows)
    ? result.truncated
      ? `${rowCount} preview of ${result.totalReturned ?? rowCount}`
      : `${rowCount} ${rowCount === 1 ? "row" : "rows"}`
    : typeof result.affectedRows === "number"
    ? `${result.affectedRows} affected`
    : "Completed";

  const metaCards: Array<{
    label: string;
    value: string;
    valueColor: [number, number, number];
  }> = [
    {
      label: "EXECUTION STATUS",
      value: result.success ? "Success" : "Failed",
      valueColor: result.success ? [5, 150, 105] : [220, 38, 38],
    },
    {
      label: "RESULT SIZE",
      value: rowsSummary,
      valueColor: [17, 17, 19],
    },
    {
      label: "DURATION",
      value: `${result.durationMs} ms`,
      valueColor: [17, 17, 19],
    },
  ];

  const cardGap = 3.5;
  const cardWidth = (CONTENT_WIDTH - cardGap * 2) / 3;
  const cardHeight = 14.5;
  metaCards.forEach((card, i) => {
    const x = MARGIN_X + i * (cardWidth + cardGap);
    doc.setFillColor(248, 248, 247);
    doc.setDrawColor(229, 229, 227);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, cursorY, cardWidth, cardHeight, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(107, 107, 115);
    doc.text(card.label, x + 3, cursorY + 4.8);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...card.valueColor);
    doc.text(card.value, x + 3, cursorY + 10.8);
  });
  cursorY += cardHeight + 6;

  // --- 3. User's Original Question ---
  if (userQuestion && userQuestion.trim().length > 0) {
    drawSectionHeading("User Question");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const qLines = doc.splitTextToSize(
      userQuestion.trim(),
      CONTENT_WIDTH - 8
    ) as string[];
    drawWrappedTextBox(qLines, {
      font: "helvetica",
      fontSize: 9.5,
      lineHeight: 4.5,
      fillColor: [248, 248, 247],
      borderColor: [229, 229, 227],
      textColor: [17, 17, 19],
    });
  }

  // --- 4. Generated SQL Query ---
  drawSectionHeading("Generated SQL Query", statementSummary);
  doc.setFont("courier", "normal");
  doc.setFontSize(8.5);
  const rawSqlLines = (sql || result.sql || "").trim().split(/\r?\n/);
  const wrappedSqlLines: string[] = [];
  for (const rawLine of rawSqlLines) {
    if (!rawLine) {
      wrappedSqlLines.push(" ");
    } else {
      const split = doc.splitTextToSize(
        rawLine,
        CONTENT_WIDTH - 8
      ) as string[];
      wrappedSqlLines.push(...split);
    }
  }
  drawWrappedTextBox(
    wrappedSqlLines.length > 0 ? wrappedSqlLines : ["-- No SQL statement"],
    {
      font: "courier",
      fontSize: 8.5,
      lineHeight: 4.2,
      fillColor: [248, 248, 247],
      borderColor: [229, 229, 227],
      textColor: [17, 17, 19],
    }
  );

  // --- 5. Failed Query or Non-Tabular Result ---
  if (!result.success) {
    drawSectionHeading("Execution Error");
    doc.setFont("courier", "normal");
    doc.setFontSize(8.5);
    const errLines = doc.splitTextToSize(
      result.error || "Query failed.",
      CONTENT_WIDTH - 8
    ) as string[];
    drawWrappedTextBox(errLines, {
      font: "courier",
      fontSize: 8.5,
      lineHeight: 4.2,
      fillColor: [254, 242, 242],
      borderColor: [254, 202, 202],
      textColor: [153, 27, 27],
    });
  } else if (!Array.isArray(result.rows)) {
    drawSectionHeading("Execution Result");
    const statusText = result.switchedDatabase
      ? `Switched active database to \`${result.switchedDatabase}\`.`
      : typeof result.affectedRows === "number"
      ? `Statement completed successfully (${result.affectedRows} ${
          result.affectedRows === 1 ? "row" : "rows"
        } affected).`
      : "Statement executed successfully.";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(statusText, CONTENT_WIDTH - 8) as string[];
    drawWrappedTextBox(lines, {
      font: "helvetica",
      fontSize: 9.5,
      lineHeight: 4.5,
      fillColor: [248, 248, 247],
      borderColor: [229, 229, 227],
      textColor: [17, 17, 19],
    });
  }

  // --- 6. Chart Visualization (only if a chart was requested and supported) ---
  if (chart && result.success && Array.isArray(result.rows)) {
    const resolvedChart = resolveChartData(result, chart, statementSummary);
    if (resolvedChart.supported) {
      const captured =
        chartImageOverride !== undefined
          ? chartImageOverride
          : await captureChartElementAsPng(chartElement);

      if (captured) {
        const typeLabel =
          resolvedChart.type === "pie" ? "Pie Chart" : "Bar Chart";
        drawSectionHeading(
          "Chart Visualization",
          `${resolvedChart.title} · ${typeLabel} (${resolvedChart.xKey} → ${resolvedChart.yKey})`
        );

        const maxImgWidth = CONTENT_WIDTH - 6;
        const maxImgHeight = 92;
        const aspect = captured.width / Math.max(1, captured.height);
        let drawW = maxImgWidth;
        let drawH = drawW / aspect;
        if (drawH > maxImgHeight) {
          drawH = maxImgHeight;
          drawW = drawH * aspect;
        }

        ensureSpace(drawH + 8);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(229, 229, 227);
        doc.setLineWidth(0.25);
        doc.roundedRect(
          MARGIN_X,
          cursorY,
          CONTENT_WIDTH,
          drawH + 6,
          1.5,
          1.5,
          "FD"
        );

        const imgX = MARGIN_X + (CONTENT_WIDTH - drawW) / 2;
        doc.addImage(captured.dataUrl, "PNG", imgX, cursorY + 3, drawW, drawH);
        cursorY += drawH + 10;

        if (resolvedChart.type === "pie") {
          const totalSum = resolvedChart.data.reduce(
            (sum, d) => sum + d.__yValue,
            0
          );
          const breakdownRows = resolvedChart.data.map((d, idx) => {
            const pct = totalSum > 0 ? (d.__yValue / totalSum) * 100 : 0;
            const pctStr =
              pct <= 0
                ? "0%"
                : pct < 0.1
                ? "<0.1%"
                : `${pct.toFixed(1).replace(/\.0$/, "")}%`;
            return {
              swatchIdx: idx,
              cells: [
                "",
                d.__xLabel,
                d.__yValue.toLocaleString(),
                pctStr,
              ],
            };
          });

          ensureSpace(22);
          autoTable(doc, {
            startY: cursorY,
            margin: {
              top: MARGIN_TOP,
              bottom: MARGIN_BOTTOM,
              left: MARGIN_X,
              right: MARGIN_X,
            },
            head: [["", resolvedChart.xLabel, resolvedChart.yLabel, "Share"]],
            body: breakdownRows.map((r) => r.cells),
            showHead: "everyPage",
            theme: "grid",
            styles: {
              font: "helvetica",
              fontSize: 8,
              cellPadding: 2,
              textColor: [17, 17, 19],
              lineColor: [229, 229, 227],
              lineWidth: 0.2,
              overflow: "linebreak",
            },
            headStyles: {
              fillColor: [248, 248, 247],
              textColor: [90, 90, 98],
              fontStyle: "bold",
            },
            columnStyles: {
              0: { cellWidth: 7 },
              2: { halign: "right", cellWidth: 32 },
              3: { halign: "right", cellWidth: 24 },
            },
            didDrawCell: (hookData) => {
              if (hookData.section === "body" && hookData.column.index === 0) {
                const hex =
                  PIE_CHART_COLORS[hookData.row.index % PIE_CHART_COLORS.length];
                const [r, g, b] = hexToRgb(hex);
                doc.setFillColor(r, g, b);
                doc.circle(
                  hookData.cell.x + hookData.cell.width / 2,
                  hookData.cell.y + hookData.cell.height / 2,
                  1.5,
                  "F"
                );
              }
            },
          });
          cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 6;
        }
      }
    }
  }

  // --- 7. Query Result Table ---
  if (result.success && Array.isArray(result.rows)) {
    const rows = result.rows;
    const columns =
      result.columns && result.columns.length > 0
        ? result.columns
        : rows.length > 0
        ? Object.keys(rows[0])
        : [];

    const tableSubtitle = result.truncated
      ? `Showing ${rows.length} of ${result.totalReturned ?? rows.length} total rows`
      : `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;

    drawSectionHeading("Query Result Data", tableSubtitle);

    if (rows.length === 0) {
      drawWrappedTextBox(
        ["Query executed successfully and returned 0 rows."],
        {
          font: "helvetica",
          fontSize: 9,
          lineHeight: 4.5,
          fillColor: [248, 248, 247],
          borderColor: [229, 229, 227],
          textColor: [90, 90, 98],
        }
      );
    } else if (columns.length > 0) {
      const compactCols = columns.length > 7;
      autoTable(doc, {
        startY: cursorY,
        margin: {
          top: MARGIN_TOP,
          bottom: MARGIN_BOTTOM,
          left: MARGIN_X,
          right: MARGIN_X,
        },
        head: [columns],
        body: rows.map((row) => columns.map((col) => formatPdfCell(row[col]))),
        showHead: "everyPage",
        horizontalPageBreak: compactCols,
        horizontalPageBreakBehaviour: "afterAllRows",
        theme: "grid",
        styles: {
          font: "helvetica",
          fontSize: compactCols ? 7.5 : 8.5,
          cellPadding: compactCols ? 1.8 : 2.3,
          overflow: "linebreak",
          textColor: [17, 17, 19],
          lineColor: [229, 229, 227],
          lineWidth: 0.2,
          valign: "middle",
        },
        headStyles: {
          fillColor: [248, 248, 247],
          textColor: [90, 90, 98],
          fontStyle: "bold",
          lineColor: [212, 212, 208],
          lineWidth: 0.25,
        },
        alternateRowStyles: {
          fillColor: [252, 252, 251],
        },
      });
      cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
    }
  }

  // --- 8. AI-Powered Data Insights ---
  if (result.insights) {
    const insights = result.insights;
    drawSectionHeading("AI-Powered Data Insights");

    // Summary
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(107, 107, 115);
    ensureSpace(14);
    doc.text("SUMMARY", MARGIN_X, cursorY + 3);
    cursorY += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const summaryLines = doc.splitTextToSize(
      insights.summary,
      CONTENT_WIDTH - 8
    ) as string[];
    drawWrappedTextBox(summaryLines, {
      font: "helvetica",
      fontSize: 9.5,
      lineHeight: 4.5,
      fillColor: [250, 250, 250],
      borderColor: [229, 229, 227],
      textColor: [17, 17, 19],
    });

    // Key Findings
    if (insights.keyFindings.length > 0) {
      ensureSpace(16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(107, 107, 115);
      doc.text("KEY FINDINGS", MARGIN_X, cursorY + 3);
      cursorY += 5;

      autoTable(doc, {
        startY: cursorY,
        margin: {
          top: MARGIN_TOP,
          bottom: MARGIN_BOTTOM,
          left: MARGIN_X,
          right: MARGIN_X,
        },
        head: [["Metric", "Value", "Context"]],
        body: insights.keyFindings.map((f) => [
          f.label,
          f.value,
          f.detail || "—",
        ]),
        showHead: "everyPage",
        theme: "grid",
        styles: {
          font: "helvetica",
          fontSize: 8.5,
          cellPadding: 2.3,
          overflow: "linebreak",
          textColor: [17, 17, 19],
          lineColor: [229, 229, 227],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [248, 248, 247],
          textColor: [90, 90, 98],
          fontStyle: "bold",
        },
        columnStyles: {
          0: { fontStyle: "bold", cellWidth: 48 },
          1: { cellWidth: 44 },
        },
      });
      cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 6;
    }

    // Important Observations
    if (insights.observations.length > 0) {
      ensureSpace(14);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(107, 107, 115);
      doc.text("IMPORTANT OBSERVATIONS", MARGIN_X, cursorY + 3);
      cursorY += 6;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      for (const obs of insights.observations) {
        const obsLines = doc.splitTextToSize(obs, CONTENT_WIDTH - 8) as string[];
        const needed = obsLines.length * 4.4 + 2.5;
        ensureSpace(needed);

        doc.setFillColor(29, 78, 216);
        doc.circle(MARGIN_X + 2, cursorY + 2.2, 0.9, "F");

        doc.setTextColor(63, 63, 70);
        let lineY = cursorY + 3.2;
        for (const line of obsLines) {
          doc.text(line, MARGIN_X + 5.5, lineY);
          lineY += 4.4;
        }
        cursorY = lineY + 1;
      }
    }
  }

  // --- 9. Running Headers (Pages 2+) & Page Numbers (All Pages) ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(142, 142, 149);
      doc.text("QueryX Analysis Report", MARGIN_X, 11);
      doc.setDrawColor(239, 239, 237);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, 13.5, PAGE_WIDTH - MARGIN_X, 13.5);
    }

    const footerLineY = PAGE_HEIGHT - 13;
    doc.setDrawColor(229, 229, 227);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, footerLineY, PAGE_WIDTH - MARGIN_X, footerLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(107, 107, 115);
    doc.text(`QueryX Report · ${dateLabel}`, MARGIN_X, PAGE_HEIGHT - 8.5);

    const pageText = `Page ${p} of ${totalPages}`;
    const pageTextWidth = doc.getTextWidth(pageText);
    doc.text(pageText, PAGE_WIDTH - MARGIN_X - pageTextWidth, PAGE_HEIGHT - 8.5);
  }

  return doc;
}

/**
 * Generate and trigger a browser download of the PDF report.
 */
export async function downloadQueryReportPdf(
  input: GeneratePdfReportInput
): Promise<string> {
  const generatedAt = input.generatedAt ?? new Date();
  const doc = await buildQueryReportPdf({ ...input, generatedAt });
  const filename = `queryx-report-${formatFilenameTimestamp(generatedAt)}.pdf`;
  doc.save(filename);
  return filename;
}
