import { drawBrief, type DashboardModel } from './strategyBrief';
import type { Analysis, Sheet, Cell } from './strategyAnalysis';
import { formatCurrency } from './finance';
export const displayCell = (c: Cell, col: string) =>
  typeof c === 'number'
    ? col.includes('(R$)')
      ? formatCurrency(c)
      : c.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
    : String(c ?? '—');
export type Format = 'executive' | 'xlsx' | 'print';
export async function exportStrategy(data: Analysis, tables: Sheet[], mode: Format, model?: DashboardModel) {
  const date = new Date();
  const filename = (
    data.scope.split(' · ')[0] +
    ' - ' +
    data.title +
    (tables.length === 1 ? ' - ' + tables[0].title : '')
  ).replace(/[\\/:*?"<>|]/g, '-');
  const stamp = date.toLocaleString('pt-BR');
  if (mode === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    const summary: Sheet = {
      title: 'Resumo',
      cols: ['Indicador', 'Valor'],
      rows: [...data.cards, ...data.info.map((n) => ['Observação', n])],
    };
    for (const t of [summary, ...tables]) {
      const ws = wb.addWorksheet(t.title.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31), {
        views: [{ state: 'frozen', ySplit: 4 }],
      });
      const n = t.cols.length;
      for (const [i, v] of [
        data.title + '   /   ' + t.title,
        data.scope,
        t.note || 'Emissão ' + stamp,
      ].entries()) {
        ws.mergeCells(i + 1, 1, i + 1, n);
        const c = ws.getCell(i + 1, 1);
        c.value = v;
        c.font = { bold: i === 0, color: { argb: i ? 'FF334C6E' : 'FFFFFFFF' }, size: i ? 10 : 13 };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i ? 'FFEFF6FF' : 'FF10213D' } };
        c.alignment = { wrapText: true, vertical: 'middle' };
        ws.getRow(i + 1).height = i === 0 ? 28 : 42;
      }
      const h = ws.addRow(t.cols);
      h.height = 27;
      h.eachCell((c, j) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF194DB5' } };
        c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        ws.getColumn(j).width =
          t === summary
            ? j === 1
              ? 32
              : 80
            : Math.max(
                21,
                Math.min(
                  54,
                  Math.max(t.cols[j - 1].length, ...t.rows.slice(0, 80).map((r) => String(r[j - 1]).length)) +
                    5,
                ),
              );
      });
      for (const values of t.rows) {
        const row = ws.addRow(values);
        row.eachCell((c, j) => {
          c.alignment = { vertical: 'middle', wrapText: true };
          if (t.cols[j - 1].includes('(R$)')) c.numFmt = '"R$" #,##0.00;[Red]("R$" #,##0.00)';
          if (row.number % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F6FB' } };
        });
      }
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: n } };
    }
    const href = URL.createObjectURL(
      new Blob([await wb.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const a = document.createElement('a');
    a.href = href;
    a.download = filename + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    return;
  }
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  drawBrief(pdf, data, stamp, model);
  if (mode === 'print') {
    pdf.autoPrint();
    const url = pdf.output('bloburl');
    const link = document.createElement('a');
    link.href = String(url);
    link.target = '_blank';
    link.rel = 'noopener';
    link.click();
  } else pdf.save(filename + ' - Resumo.pdf');
}
