import type { Analysis, Sheet, Cell } from './strategyAnalysis';
import { formatCurrency } from './finance';
export const displayCell = (c: Cell, col: string) =>
  typeof c === 'number'
    ? col.includes('(R$)')
      ? formatCurrency(c)
      : c.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
    : String(c ?? '—');
export type Format = 'executive' | 'detailed' | 'xlsx' | 'print';
export async function exportStrategy(data: Analysis, tables: Sheet[], mode: Format) {
  const date = new Date();
  const filename = (data.scope.split(' · ')[0] + ' - ' + data.title + (tables.length===1?' - '+tables[0].title:'')).replace(/[\\/:*?"<>|]/g, '-');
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
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const txt = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/[^\u0020-\u00ff–—]/g, ' ');
  let y = 28;
  const line = (s: string, size = 10, bold = false) => {
    pdf
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(26, 48, 79);
    const lines = pdf.splitTextToSize(txt(s), 269);
    if (y + lines.length * size * 0.44 > 193) {
      pdf.addPage();
      y = 28;
    }
    pdf.text(lines, 14, y);
    y += lines.length * size * 0.44 + 3;
  };
  const table = (cols: string[], rows: Cell[][]) => {
    autoTable(pdf, {
      startY: y,
      margin: { top: 26, bottom: 17, left: 14, right: 14 },
      head: [cols],
      body: rows.map((r) => r.map((c, i) => txt(displayCell(c, cols[i])))),
      theme: 'striped',
      styles: { fontSize: cols.length > 6 ? 7.5 : 9, cellPadding: 2.2, overflow: 'linebreak' },
      headStyles: { fillColor: [23, 61, 123] },
      columnStyles: Object.fromEntries(
        cols.map((c, i) => [i, c.includes('(R$)') ? { halign: 'right', cellWidth: 30 } : {}]),
      ),
      rowPageBreak: 'avoid',
    });
    y = (pdf as any).lastAutoTable.finalY + 10;
  };
  line(data.title, 17, true);
  table(['Indicador', 'Valor'], data.cards);
  for (const note of data.info) line(note);
  const executive = mode === 'executive';
  const nonempty = tables.filter((t) => t.rows.length > 0);
  if (!nonempty.length) line('Nenhum registro para os filtros selecionados.');
  for (const t of executive ? nonempty.slice(0, 3) : nonempty) {
    if (y > 145) {
      pdf.addPage();
      y = 28;
    }
    line(
      t.title +
        ' · ' +
        t.rows.length +
        ' registros' +
        (executive && t.rows.length > 5 ? ' · primeiros 5' : ''),
      12,
      true,
    );
    if (t.note) line(t.note, 9);
    table(t.cols, executive ? t.rows.slice(0, 5) : t.rows);
  }
  for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
    pdf.setPage(i);
    pdf.setFillColor(16, 33, 61).rect(0, 0, 297, 21, 'F');
    pdf
      .setTextColor(255)
      .setFontSize(10)
      .setFont('helvetica', 'bold')
      .text(
        'PROJETELE   /   ' +
          txt(data.title.toUpperCase()) +
          (executive ? '   /   EXECUTIVO' : '   /   DETALHADO'),
        14,
        8,
      );
    pdf.setFont('helvetica', 'normal').setFontSize(8).text(txt(data.scope), 14, 15, { maxWidth: 269 });
    pdf
      .setTextColor(68, 89, 117)
      .text('Emitido em ' + stamp + '    |    ' + i + ' / ' + pdf.getNumberOfPages(), 14, 203);
  }
  if (mode === 'print') {
    pdf.autoPrint();
    const url = pdf.output('bloburl');
    const link = document.createElement('a');
    link.href = String(url);
    link.target = '_blank';
    link.rel = 'noopener';
    link.click();
  } else pdf.save(filename + (executive ? ' - Executivo.pdf' : ' - Detalhado.pdf'));
}
