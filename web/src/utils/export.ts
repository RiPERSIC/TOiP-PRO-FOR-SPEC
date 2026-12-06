// Экспорт таблиц в CSV, графиков в PNG и блоков на печать.

export interface ExportColumn<T> {
  key: string;
  header: string;
  value?: (row: T) => unknown;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatCsvDate(value: string): string | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return dateOnly[3] + '.' + dateOnly[2] + '.' + dateOnly[1];

  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day =
    pad2(date.getDate()) + '.' + pad2(date.getMonth() + 1) + '.' + date.getFullYear();
  return day + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    return (
      pad2(value.getDate()) +
      '.' +
      pad2(value.getMonth() + 1) +
      '.' +
      value.getFullYear() +
      ' ' +
      pad2(value.getHours()) +
      ':' +
      pad2(value.getMinutes())
    );
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value).replace('.', ',') : '';
  }
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  if (typeof value === 'object') return JSON.stringify(value);

  const text = String(value).replace(/[\u00a0\u2009\u202f]/g, ' ').trim();
  const formattedDate = formatCsvDate(text);
  if (formattedDate) return formattedDate;

  // Приводим уже отформатированные числа к виду, который Excel читает как число.
  if (/^-?\d{1,3}(?: \d{3})+(?:,\d+)?$/.test(text)) return text.replace(/ /g, '');
  return text;
}

function csvEscape(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return /[;"\n\r]/.test(value) ? '"' + escaped + '"' : escaped;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Выгрузка таблицы в CSV (Excel: UTF-8 BOM, разделитель «;»). */
export function exportToCsv<T>(filename: string, columns: ExportColumn<T>[], rows: T[]): void {
  const header = columns.map((column) => csvEscape(column.header)).join(';');
  const lines = rows.map((row) => {
    const record = row as unknown as Record<string, unknown>;
    return columns
      .map((column) => {
        const raw = column.value ? column.value(row) : record[column.key];
        return csvEscape(cellToString(raw));
      })
      .join(';');
  });
  const csv = '\uFEFF' + [header, ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const name = filename.toLowerCase().endsWith('.csv') ? filename : filename + '.csv';
  downloadBlob(blob, name);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Не удалось отрисовать график.'));
    image.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Не удалось сформировать PNG.'));
    }, 'image/png');
  });
}

/** Сохранение SVG-графика (Recharts) в PNG. */
export async function chartToPng(el: HTMLElement | null, filename = 'chart.png'): Promise<void> {
  if (!el) throw new Error('Не найден элемент графика.');
  const svg = el instanceof SVGSVGElement ? el : el.querySelector('svg');
  if (!svg) throw new Error('В элементе нет SVG-графика.');

  const rect = svg.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width || 800));
  const height = Math.max(1, Math.round(rect.height || 400));
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const serialized = new XMLSerializer().serializeToString(clone);
  const svgUrl = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }));

  try {
    const image = await loadImage(svgUrl);
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas недоступен.');

    const surface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
    if (surface) context.fillStyle = surface;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas);
    const name = filename.toLowerCase().endsWith('.png') ? filename : filename + '.png';
    downloadBlob(blob, name);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PRINT_FRAME_ATTR = 'data-print-frame';
const PRINT_FRAME_TIMEOUT = 60000;

/**
 * Сброс экранных стилей приложения для печати: убираем внешние отступы и
 * max-width страницы, останавливаем анимации (иначе клон печатается в
 * начальном кадре со сдвигом), растягиваем обрезанные таблицы.
 */
const PRINT_RESET_CSS = `
@page { size: A4 portrait; margin: 12mm; }
html, body {
  margin: 0 !important;
  padding: 0 !important;
  width: auto !important;
  min-width: 0 !important;
  height: auto !important;
  background: #fff !important;
}
body {
  color: #1a1a1a !important;
  font-family: var(--font, "Segoe UI", Arial, sans-serif);
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
.print-root,
.page,
.page-reports__sheet {
  margin: 0 !important;
  padding: 0 !important;
  max-width: none !important;
  width: auto !important;
  min-height: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  background: #fff !important;
  overflow: visible !important;
}
.page-head { margin-bottom: 14px !important; padding-bottom: 8px !important; }
.no-print,
.an-filters-wrap,
nav,
aside,
button:not(.an-calendar__day),
.ui-btn { display: none !important; }
/* Дни календаря ТО — кнопки, но они часть печатного содержимого. */
button.an-calendar__day { display: flex !important; }
*, *::before, *::after {
  animation: none !important;
  transition: none !important;
  box-shadow: none !important;
  text-shadow: none !important;
  transform: none !important;
  opacity: 1 !important;
}
.page > *,
.an-block,
.an-stack > *,
.ui-card,
.page-reports__panel { break-inside: auto !important; }
.an-donut { break-inside: avoid; }
.ui-card__head,
.an-block__table-head,
.page-reports__chart,
.page-reports__kpis,
.page-reports__doc-head { break-inside: avoid; }
/* Карточки диаграмм переносятся целиком, без пустых рамок на предыдущей странице. */
.page-reports__overview > .ui-card.page-reports__overview-donut { break-inside: avoid !important; }
/* Подпись и экранная подсказка о предпросмотре не должны занимать место в печати. */
.page-reports__doc-foot,
.page-reports__preview-note { display: none !important; }
/* Заголовок не должен оставаться внизу страницы без первых строк содержимого. */
.ui-card__head,
.an-block__table-head { break-after: avoid; }
/* Аналитика: каждый раздел печатается с новой страницы, без пустых обрывков карточек. */
.an-stack > .an-block { break-before: page; }
.an-stack > .an-block:first-child { break-before: auto; }
.an-donuts { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
.an-donut,
.an-calendar { break-inside: avoid; }
table { width: 100% !important; border-collapse: collapse !important; }
thead { display: table-header-group !important; }
tr, th, td { break-inside: avoid !important; }
th, .ui-table th { position: static !important; }
.page-reports__table-wrap,
.ui-table-wrap,
.ui-table-container { max-height: none !important; overflow: visible !important; }
img, svg, canvas { max-width: 100% !important; }
`;

function buildPrintDocument(el: HTMLElement, title: string): string {
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n');
  const lang = document.documentElement.lang || 'ru';
  return (
    '<!DOCTYPE html><html lang="' +
    escapeHtml(lang) +
    '"><head><meta charset="utf-8"><base href="' +
    escapeHtml(document.baseURI) +
    '"><title>' +
    escapeHtml(title) +
    '</title>' +
    styles +
    '<style>' +
    PRINT_RESET_CSS +
    '</style></head><body><div class="print-root">' +
    el.outerHTML +
    '</div></body></html>'
  );
}

/**
 * Печать произвольного блока (PDF через диалог печати браузера).
 * Используется скрытый iframe: он не оставляет вкладку about:blank и
 * изолирует печатные стили от приложения.
 */
export function printBlock(el: HTMLElement | null, title: string): void {
  if (!el) throw new Error('Не найден блок для печати.');

  // Убираем кадры от прошлых вызовов, если браузер не прислал afterprint.
  document
    .querySelectorAll<HTMLIFrameElement>('iframe[' + PRINT_FRAME_ATTR + ']')
    .forEach((frame) => frame.remove());

  const frame = document.createElement('iframe');
  frame.setAttribute(PRINT_FRAME_ATTR, '');
  frame.setAttribute('title', title);
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;background:#fff;';

  const previousTitle = document.title;
  let cleanedUp = false;
  let printStarted = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (document.title === title) document.title = previousTitle;
    frame.remove();
  };

  const startPrint = () => {
    if (printStarted || cleanedUp) return;
    printStarted = true;
    const printWindow = frame.contentWindow;
    if (!printWindow) {
      cleanup();
      return;
    }
    printWindow.addEventListener('afterprint', cleanup, { once: true });
    // Страховка для браузеров без afterprint и для отменённого предпросмотра.
    window.setTimeout(cleanup, PRINT_FRAME_TIMEOUT);
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      cleanup();
    }
  };

  const handleLoad = () => {
    if (!frame.contentDocument?.querySelector('.print-root')) return;
    const fonts = frame.contentWindow?.document.fonts;
    const fontReady = fonts ? fonts.ready.catch(() => undefined) : Promise.resolve();
    void fontReady.then(() => window.setTimeout(startPrint, 60));
    // Если шрифты не отдали ready, печать всё равно должна открыться.
    window.setTimeout(startPrint, 2000);
  };

  document.title = title;
  frame.srcdoc = buildPrintDocument(el, title);
  frame.addEventListener('load', handleLoad);
  document.body.appendChild(frame);
}
