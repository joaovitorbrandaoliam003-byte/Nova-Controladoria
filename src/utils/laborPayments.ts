export const laborLabels = {
  salary: 'Salários líquidos conciliados com a folha',
  termination: 'Rescisões líquidas conciliadas',
  manual: 'Folha líquida baixada pela planilha',
  otherSalary: 'Demais salários e ordenados',
  vacation: 'Férias pagas',
  bonus: '13º salário pago',
  monthlyFund: 'FGTS mensal',
  terminationFund: 'FGTS rescisório e multas',
  otherFund: 'FGTS sem competência confirmada',
  social: 'INSS patronal',
  tax: 'Provisão de impostos com baixa',
  other: 'Outros desembolsos',
} as const;
export type LaborKey = keyof typeof laborLabels;
export const laborKeys = Object.keys(laborLabels) as LaborKey[];
export function classifyLaborPayment(label:string, payroll:boolean, tax:boolean, monthlyFund:boolean, termination:boolean, social:boolean, fund:boolean):LaborKey {
  if(payroll) return /^Rescisão líquida/i.test(label)?'termination':/^Baixa gerencial/i.test(label)?'manual':'salary';
  if(tax) return 'tax';
  if(monthlyFund && !termination) return 'monthlyFund';
  if(social) return 'social';
  if(fund) return termination?'terminationFund':'otherFund';
  if(/^f[ée]rias\b/i.test(label)) return 'vacation';
  if(/^(13[º°o]?\s*sal|d[ée]cimo terceiro)/i.test(label)) return 'bonus';
  if(/^sal[áa]rios? e ordenados/i.test(label)) return 'otherSalary';
  return 'other';
}
