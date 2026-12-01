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
          row.eachCell((cell,col) => headers.set(clean(cell.text).replace(/[^a-z]+/g, ' ').trim(),col));
          description = [...headers].find(([key])=>/^(descricao(?: do (?:item|servico))?|natureza|categoria|item descricao)$/.test(key))?.[1] ?? 0;
          total = [...headers].find(([key])=>/^(total(?: r)?|valor total(?: r)?|r total|r previsto|valor previsto(?: r)?|orcamento)$/.test(key))?.[1] ?? 0;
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
    const image = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(2, 3000 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) { image.close(); throw Error('Não foi possível preparar a foto.'); }
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    await worker.setParameters({tessedit_pageseg_mode: '6' as import('tesseract.js').PSM});
    const {data} = await worker.recognize(canvas);
    return data.text.split('\n').flatMap(line => {
      const row = line.trim().replace(/^[\[|_\s]+/, '').match(/^\d+\s*[|_\[\]]*\s*(.+?)[\s|_]+(?:V[B8E]|UN|M[²³23]?|KG|H|MES|MÊS|CJ|GL)\b.*?(-?\d[\d.,]*[,.]\d{2})\s*[|_\[\]]*\s*$/iu);
      if (!row) return [];
      const category = row[1].replace(/^[|_\[\]\s]+|[|_\[\]\s]+$/g, '').trim();
      const cents = row[2].slice(-2);
      const integer = row[2].slice(0,-3).replace(/[.,]/g,'');
      const amount = integer + ',' + cents;
      if (!category || skip(category) || !(budgetAmount(amount)>0)) return [];
      return [{category, amount}];
    });
  } finally { await worker.terminate(); }
}
