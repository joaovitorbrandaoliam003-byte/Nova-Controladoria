export type BudgetItem = { category: string; amount: string };

const clean = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const skip = (value: string) => /^(subtotal|total|valor global|bdi|impostos?)/.test(clean(value));
export function budgetAmount(value: string): number {
  const plain = value.replace(/R\$|\s/g, '');
  const number = Number(plain.includes(',') ? plain.replace(/\./g, '').replace(',', '.') : plain);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : NaN;
}
export async function readBudget(file: File): Promise<BudgetItem[]> {
  if (file.size > 15 * 1024 * 1024) throw Error('Selecione um arquivo de até 15 MB.');
  if (/\.xlsx$/i.test(file.name)) {
    const {default: ExcelJS} = await import('exceljs');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const items: BudgetItem[] = [];
    for (const sheet of book.worksheets) {
      let description = 0, total = 0;
      sheet.eachRow(row => {
        if (!description || !total) {
          const headers = new Map<string,number>();
          row.eachCell((cell,col) => headers.set(clean(cell.text).replace(/[^a-z ]/g,'').trim(),col));
          description = [...headers].find(([key])=>/^(descricao|natureza|categoria|item descricao)$/.test(key))?.[1] ?? 0;
          total = [...headers].find(([key])=>/^(total|valor total|r total|r previsto|valor previsto|orcamento)$/.test(key))?.[1] ?? 0;
          return;
        }
        const category = row.getCell(description).text.trim();
        const cell = row.getCell(total);
        const raw = cell.value;
        const value = typeof raw==='object' && raw && 'result' in raw ? raw.result : raw;
        const amount = budgetAmount(String(value ?? ''));
        if(category && !skip(category) && amount > 0) items.push({category,amount:String(amount)});
      });
      if (items.length) return items;
    }
    return items;
  }
  const {createWorker} = await import('tesseract.js');
  const worker = await createWorker('por');
  try {
    const {data} = await worker.recognize(file);
    return data.text.split('\n').flatMap(line => {
      const row = line.trim().match(/^\d+\s+(.+?)\s+(?:VB|UN|M[²³23]?|KG|H|MES|MÊS|CJ|GL|%)\s+.*?(-?\d[\d.]*,\d{2})\s*$/iu);
      if (!row || skip(row[1]) || !(budgetAmount(row[2]) > 0)) return [];
      return [{category: row[1].trim(), amount:row[2]}];
    });
  } finally { await worker.terminate(); }
}
