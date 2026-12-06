// Настоящий PDF для демо-экспорта отчётов.
// Встроенные шрифты jsPDF не содержат кириллицы, поэтому подключаем
// урезанный PT Sans (OFL). Файлы .b64 лежат рядом с TTF-исходниками
// и читаются как текст, чтобы одинаково работать в Vite и в тестах.

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ptSansRegular from '../../assets/fonts/pt-sans-regular.ttf.b64?raw';
import ptSansBold from '../../assets/fonts/pt-sans-bold.ttf.b64?raw';

export interface ReportPdfDataset {
  title: string;
  header: string[];
  rows: string[][];
}

export interface ReportPdfMeta {
  /** Дата формирования в формате «дд.мм.гггг». */
  generatedAt: string;
}

export interface ReportPdfFile {
  contentBase64: string;
  byteLength: number;
}

const FONT_FAMILY = 'PTSans';
const PAGE_MARGIN = 14;

const COLORS = {
  ink: [25, 24, 19] as [number, number, number],
  muted: [87, 81, 70] as [number, number, number],
  border: [217, 211, 196] as [number, number, number],
  surface2: [247, 243, 233] as [number, number, number],
  primary: [27, 74, 114] as [number, number, number],
  paper: [255, 253, 247] as [number, number, number],
};

/** jsPDF ждёт «голую» base64-строку без переводов строк. */
function fontBase64(raw: string): string {
  return raw.replace(/\s+/g, '');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function registerFonts(doc: jsPDF): void {
  doc.addFileToVFS('PTSans-Regular.ttf', fontBase64(ptSansRegular));
  doc.addFont('PTSans-Regular.ttf', FONT_FAMILY, 'normal');
  doc.addFileToVFS('PTSans-Bold.ttf', fontBase64(ptSansBold));
  doc.addFont('PTSans-Bold.ttf', FONT_FAMILY, 'bold');
}

function drawFirstPageHeader(doc: jsPDF, dataset: ReportPdfDataset, meta: ReportPdfMeta): void {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.ink);
  doc.text('ТОиР-Проф', PAGE_MARGIN, 17);

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text('АО «ПМЗ» · демо-режим', pageWidth - PAGE_MARGIN, 17, { align: 'right' });

  doc.setDrawColor(...COLORS.primary);
  doc.setLineWidth(0.5);
  doc.line(PAGE_MARGIN, 22, pageWidth - PAGE_MARGIN, 22);

  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...COLORS.ink);
  doc.text(dataset.title, PAGE_MARGIN, 32);

  doc.setFont(FONT_FAMILY, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text('Сформировано: ' + meta.generatedAt, PAGE_MARGIN, 37.5);
  doc.text('Документ сформирован автоматически', pageWidth - PAGE_MARGIN, 37.5, { align: 'right' });
}

function tableFontSize(columnCount: number): number {
  if (columnCount >= 9) return 7.2;
  if (columnCount >= 7) return 7.8;
  if (columnCount >= 5) return 8.4;
  return 9;
}

function drawFooters(doc: jsPDF, dataset: ReportPdfDataset): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);

    if (page > 1) {
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.muted);
      doc.text('ТОиР-Проф · ' + dataset.title, PAGE_MARGIN, 12);
      doc.text('Стр. ' + page + ' из ' + pageCount, pageWidth - PAGE_MARGIN, 12, { align: 'right' });
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(PAGE_MARGIN, 15, pageWidth - PAGE_MARGIN, 15);
    }

    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(PAGE_MARGIN, pageHeight - 13, pageWidth - PAGE_MARGIN, pageHeight - 13);
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.muted);
    doc.text('ТОиР-Проф · демонстрационные данные', PAGE_MARGIN, pageHeight - 8.5);
    doc.text('Стр. ' + page + ' из ' + pageCount, pageWidth - PAGE_MARGIN, pageHeight - 8.5, {
      align: 'right',
    });
  }
}

/** Формирует PDF-отчёт с шапкой, таблицей, повтором заголовка и нумерацией страниц. */
export function buildReportPdf(dataset: ReportPdfDataset, meta: ReportPdfMeta): ReportPdfFile {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  registerFonts(doc);
  drawFirstPageHeader(doc, dataset, meta);

  if (dataset.rows.length === 0) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('Нет данных за выбранный период.', PAGE_MARGIN, 48);
  } else {
    const fontSize = tableFontSize(dataset.header.length);
    autoTable(doc, {
      startY: 43,
      head: [dataset.header],
      body: dataset.rows,
      margin: { top: 22, right: PAGE_MARGIN, bottom: 18, left: PAGE_MARGIN },
      theme: 'grid',
      styles: {
        font: FONT_FAMILY,
        fontSize,
        cellPadding: { top: 1.7, right: 2, bottom: 1.7, left: 2 },
        textColor: COLORS.ink,
        lineColor: COLORS.border,
        lineWidth: 0.15,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        font: FONT_FAMILY,
        fontStyle: 'bold',
        fontSize: fontSize - 0.2,
        fillColor: COLORS.primary,
        textColor: COLORS.paper,
        halign: 'left',
      },
      alternateRowStyles: { fillColor: COLORS.surface2 },
    });
  }

  drawFooters(doc, dataset);

  const buffer = doc.output('arraybuffer');
  return {
    contentBase64: arrayBufferToBase64(buffer),
    byteLength: buffer.byteLength,
  };
}
