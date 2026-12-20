import type { Lancamento, CentroCusto } from '../types/construction';
import type { CashRow } from './cashProjection';

export const normalizePurchase = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const moneyCents = (amount: number) => Math.round(Number(amount)*100);
const median = (values: number[]) => {
  const sorted = [...values].sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  return sorted.length ? (sorted[mid]+sorted[Math.floor((sorted.length-1)/2)])/2 : 0;
};
const sum = (values:number[]) => values.reduce((a,b)=>a+b,0);
const groupKey = (...parts:string[]) => JSON.stringify(parts.map(normalizePurchase));
const isThirdPartyTransfer = (s:string) => /\borigem\s+\d+|\bdestino\s+\d+|^projetele\b|^almoxarifado\b/.test(normalizePurchase(s));
const excludedCost = (category:string,plan:string) => /mao de obra (direta|indireta|sem divisao)|ferias|decimo|13[ºo]|salarios|salario|encargos|impost|tribut|darf|fgts|inss|adiantamento|rescisao|irrf/.test(normalizePurchase(category))
  || /retencao de|salarios e ordenados|encargos sociais|^darf\b|^fgts\b|^inss\b/.test(normalizePurchase(plan));
const uncertain = (s:string) => /apropriacao gerencial|pagamento nao comprovado|baixa gerencial|data de referencia|provisao/.test(normalizePurchase(s));

export type PurchaseMovement = {
  id:string; date:string; category:string; plan:string; supplier:string; document:string; description:string;
  cents:number; quantity?:number; unit?:string; unitCents?:number; internal:boolean; reference:boolean;
};
export type SupplierComparison = {
  name:string; cents:number; count:number; medianCents:number; minCents:number; maxCents:number;
  movements:PurchaseMovement[];
};
export type PurchaseGroup = {
  id:string; category:string; plan:string; cents:number; count:number; suppliers:SupplierComparison[];
  low?:SupplierComparison; high?:SupplierComparison; spread:number|null; topShare:number|null;
};
export type UnitSupplier = {name:string; quantity:number; cents:number; unitCents:number; count:number; movements:PurchaseMovement[]};
export type UnitComparison = {id:string; category:string; item:string; unit:string; suppliers:UnitSupplier[]; low:UnitSupplier; high:UnitSupplier; spread:number; scenarioCents:number};
export type RecurringCost = {id:string; category:string; item:string; supplier:string; reference:boolean; months:{month:string;cents:number;movements:PurchaseMovement[]}[]; totalCents:number; lastCents:number; minCents:number; maxCents:number};

function documentedUnit(e:Lancamento, description:string, category:string, supplier:string) {
  // VB, generic "1 un" ledger rows and payments without item specifications are not quantities.
  const q=Number(e.quantity), price=Number(e.unitPrice), unit=normalizePurchase(e.unit??'');
  const item=normalizePurchase(description);
  if(!Number.isFinite(q)||q<=0||!Number.isFinite(price)||price<=0||!unit||/^(vb|verba|global|servico|lote|mes|mensal)$/.test(unit)) return;
  if(q===1&&/^(un|und|unidade|pc|peca)$/.test(unit)) return;
  if(item.length<9||item===normalizePurchase(category)||item===normalizePurchase(supplier)||/^(equipamentos e ferramentas|equipamentos|material aplicado em obra|insumos|materiais|aluguel|servicos|compras|combustiveis|manutencoes)$/.test(item)) return;
  if(Math.abs(moneyCents(e.amount)-moneyCents(q*price))>1) return;
  return {quantity:q,unit,unitCents:price*100};
}

function recurringIdentity(m:PurchaseMovement) {
  // Only explicit monthly contract descriptions, or a specific rental description
  // repeated across months. Never merge assets based solely on financial plan.
  const raw=m.description.trim();
  const name=raw.split(/\s[-–—]\scompet[eê]ncia\s/i)[0].split(/\s[-–—]\sapropria[cç][aã]o\s/i)[0].trim();
  if(/^(locacao mensal|aluguel de caminhao)\b/.test(normalizePurchase(name))) return name;
  return '';
}

/** Derived only from already reconciled ledger entries. No budget, cash, or tax changes. */
export function buildPurchaseIntelligence(entries:readonly Lancamento[], imported:readonly CashRow[], centers:readonly CentroCusto[], from='',to='') {
  const original = new Map(imported.map(row=>['imported-cash:'+row.id+':debito',row]));
  const centerMap = new Map(centers.map(c=>[c.id,c.category]));
  const procurement:PurchaseMovement[]=[];
  let excludedReferenceCents=0, excludedInternalCents=0, missingSupplierCents=0;
  for(const e of entries) {
    if(e.type!=='custo_realizado'||e.status!=='Pago'||e.id.startsWith('provision-fpg:')||(from&&e.date<from)||(to&&e.date>to)) continue;
    const source=original.get(e.id), category=e.costCategory?.trim()||centerMap.get(e.costCenterId??'')||'Geral';
    const plan=source?.plano_financeiro?.trim()||e.description?.trim()||category;
    if(excludedCost(category,plan)) continue;
    const cents=moneyCents(e.amount); if(!Number.isFinite(cents)||!cents) continue;
    const supplier=e.supplierOrClient?.trim()||'Não informado';
    const description=source?.descricao_controladoria?.trim()||e.description?.trim()||plan;
    const internal=isThirdPartyTransfer(supplier);
    const reference=uncertain(description);
    const knownSupplier=normalizePurchase(supplier)!=='nao informado';
    // Imported financial rows have no item quantity or unit price in their schema.
    const quantities=!source&&!e.id.startsWith('imported-cash:')&&!internal&&!reference&&knownSupplier&&cents>0?documentedUnit(e,description,category,supplier):undefined;
    procurement.push({id:e.id,date:e.date,category,plan,supplier,document:e.documentNumber||'—',description,cents,internal,reference,...quantities});
    if(reference) excludedReferenceCents+=cents;
    else if(internal) excludedInternalCents+=cents;
    else if(!knownSupplier) missingSupplierCents+=cents;
  }
  const external=procurement.filter(m=>!m.internal&&!m.reference&&normalizePurchase(m.supplier)!=='nao informado');
  const grouped=new Map<string,PurchaseMovement[]>();
  for(const m of external) {
    const id=groupKey(m.category,m.plan);
    const list=grouped.get(id)??[];list.push(m);grouped.set(id,list);
  }
  const groups:PurchaseGroup[]=[];
  for(const [id,items] of grouped) {
    const bySupplier=new Map<string,PurchaseMovement[]>();
    for(const m of items) {const key=normalizePurchase(m.supplier);const list=bySupplier.get(key)??[];list.push(m);bySupplier.set(key,list);}
    const suppliers=[...bySupplier.values()].map(movements=>{
      const positives=movements.filter(m=>m.cents>0).map(m=>m.cents);
      return {name:movements[0].supplier,cents:sum(movements.map(m=>m.cents)),count:positives.length,
        medianCents:median(positives),minCents:positives.length?Math.min(...positives):0,maxCents:positives.length?Math.max(...positives):0,movements};
    }).filter(s=>s.count>0||s.cents!==0).sort((a,b)=>b.cents-a.cents);
    const valid=suppliers.filter(s=>s.count>=2).sort((a,b)=>a.medianCents-b.medianCents);
    const low=valid.length>=2?valid[0]:undefined, high=valid.length>=2?valid[valid.length-1]:undefined;
    const total=sum(items.map(m=>m.cents));
    const positiveNet=sum(suppliers.map(s=>Math.max(0,s.cents)));
    if(!suppliers.some(s=>s.count>0)) continue;
    groups.push({id,category:items[0].category,plan:items[0].plan,cents:total,count:items.filter(m=>m.cents>0).length,suppliers,low,high,
      spread:low&&high&&low.medianCents>0?(high.medianCents/low.medianCents-1)*100:null,
      topShare:positiveNet>0?Math.max(0,suppliers[0]?.cents??0)/positiveNet*100:null});
  }
  groups.sort((a,b)=>b.cents-a.cents);
  const unitGroups=new Map<string,PurchaseMovement[]>();
  for(const m of external) if(m.quantity&&m.unit&&m.unitCents) {
    const id=groupKey(m.category,m.description,m.unit);const list=unitGroups.get(id)??[];list.push(m);unitGroups.set(id,list);
  }
  const units:UnitComparison[]=[];
  for(const [id,items] of unitGroups) {
    const map=new Map<string,PurchaseMovement[]>();
    for(const m of items){const key=normalizePurchase(m.supplier);const arr=map.get(key)??[];arr.push(m);map.set(key,arr);}
    // An identified reversal may change the effective price; avoid declaring a bargain.
    if(external.some(m=>m.cents<0&&normalizePurchase(m.category)===normalizePurchase(items[0].category)&&
      (normalizePurchase(m.description)===normalizePurchase(items[0].description)||items.some(i=>i.document!=='—'&&normalizePurchase(m.document)===normalizePurchase(i.document)&&normalizePurchase(m.supplier)===normalizePurchase(i.supplier))))) continue;
    const suppliers=[...map.values()].map(movements=>{
      const quantity=sum(movements.map(m=>m.quantity!)), cents=sum(movements.map(m=>m.cents));
      return {name:movements[0].supplier,quantity,cents,unitCents:cents/quantity,count:movements.length,movements};
    }).sort((a,b)=>a.unitCents-b.unitCents);
    if(suppliers.length<2) continue;
    const low=suppliers[0],high=suppliers[suppliers.length-1];
    units.push({id,category:items[0].category,item:items[0].description,unit:items[0].unit!,suppliers,low,high,
      spread:(high.unitCents/low.unitCents-1)*100,scenarioCents:Math.max(0,Math.round(sum(suppliers.map(s=>s.cents-s.quantity*low.unitCents))))});
  }
  units.sort((a,b)=>b.scenarioCents-a.scenarioCents);
  const recMap=new Map<string,{item:string;movements:PurchaseMovement[]}>();
  for(const m of procurement) {
    const item=recurringIdentity(m); if(!item)continue;
    const id=groupKey(m.category,item,m.supplier);
    const group=recMap.get(id)??{item,movements:[]};group.movements.push(m);recMap.set(id,group);
  }
  const recurring:RecurringCost[]=[];
  for(const [id,{item,movements}] of recMap) {
    const monthsMap=new Map<string,PurchaseMovement[]>();
    for(const m of movements) {
      const match=m.description.match(/compet[eê]ncia\s+(\d{2})\/(\d{4})/i);
      const month=match?match[2]+'-'+match[1]:m.date.slice(0,7);
      if(!/^\d{4}-\d{2}$/.test(month))continue;
      const arr=monthsMap.get(month)??[];arr.push(m);monthsMap.set(month,arr);
    }
    const months=[...monthsMap.entries()].map(([month,movements])=>({month,cents:sum(movements.map(m=>m.cents)),movements})).sort((a,b)=>a.month.localeCompare(b.month));
    const positive=months.filter(m=>m.cents>0);
    if(positive.length<2)continue;
    recurring.push({id,category:movements[0].category,item,supplier:movements[0].supplier,reference:movements.some(m=>m.reference),months,
      totalCents:sum(months.map(m=>m.cents)),lastCents:positive[positive.length-1].cents,minCents:Math.min(...positive.map(m=>m.cents)),maxCents:Math.max(...positive.map(m=>m.cents))});
  }
  recurring.sort((a,b)=>b.totalCents-a.totalCents);
  return {groups,units,recurring,externalCents:sum(external.map(m=>m.cents)),eligibleCount:external.filter(m=>m.cents>0).length,
    unitCount:external.filter(m=>m.quantity&&m.cents>0).length,excludedReferenceCents,excludedInternalCents,missingSupplierCents,
    categories:[...new Set(procurement.map(m=>m.category))].sort((a,b)=>a.localeCompare(b,'pt-BR'))};
}
