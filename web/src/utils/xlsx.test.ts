import { buildXlsx } from './xlsx';

function archiveText(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

describe('buildXlsx', () => {
  it('собирает ZIP-архив с листом и данными отчёта', () => {
    const file = buildXlsx('Заявки', ['Номер', 'Количество'], [['Z-1', '3']]);

    expect(file.contentBase64.startsWith('UEsDB')).toBe(true);
    expect(file.byteLength).toBeGreaterThan(500);

    const archive = archiveText(file.contentBase64);
    expect(archive).toContain('xl/worksheets/sheet1.xml');
    expect(archive).toContain('xl/workbook.xml');
    expect(archive).toContain('Заявки');
    expect(archive).toContain('Номер');
    expect(archive).toContain('Z-1');
    expect(archive).toContain('<v>3</v>');
  });

  it('очищает недопустимые символы в названии листа', () => {
    const file = buildXlsx('Отчёт: ТО/ТР?', ['Показатель'], [['Простои']]);
    const archive = archiveText(file.contentBase64);

    expect(archive).toContain('name="Отчёт  ТО ТР"');
    expect(archive).not.toContain('Отчёт: ТО/ТР?');
  });
});
