import ExcelJS from 'exceljs';
import {canonicalCounterpartyName} from './counterparty';
export type FinancialRow = {descricao_controladoria?:string|null;item_orcamento?:string|null;valor_medicao?:number|null;credito_original?:number|null;categoria_controladoria?:string;data_baixa:string; vencimento:string|null; contraparte:string; titulo_parcela:string; documento:string; codigo_plano:string; plano_financeiro:string; credito:number; debito:number; saldo_origem:number|null; pagina_pdf:number|null; linha_origem:number};
export const fields=['data_baixa','vencimento','contraparte','titulo_parcela','documento','codigo_plano','plano_financeiro','credito','debito','saldo_origem','pagina_pdf'] as const;
export const headers=['Data de baixa','Vencimento','Fornecedor / cliente / contraparte','Título / parcela','Documento','Código','Plano financeiro','Crédito (R$)','Débito (R$)','Saldo da origem (R$)','Página PDF'];
const norm=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function date(v:unknown):string|null{
 if(v instanceof Date && !isNaN(v.getTime()))return v.toISOString().slice(0,10);
 if(typeof v==='number'&&v>0&&v<100000)return new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10);
 const s=String(v??'').trim(); const m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);const iso=m?m[3]+'-'+m[2]+'-'+m[1]:s;
 return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&!isNaN(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
}
function number(v:unknown):number{if(v===null||v===undefined||v==='')return 0;const s=String(v).replace(/R\$|\s/g,'');const n=typeof v==='number'?v:Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):s);if(!Number.isFinite(n))throw new Error('Valor inválido');return Math.round(n*100)/100;}
export async function parseFinancial(buffer:ArrayBuffer){
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(buffer);const sheet=wb.worksheets[0];if(!sheet)throw new Error('Planilha vazia');let header=0;let cols:number[]=[];const rows:FinancialRow[]=[];const warnings:string[]=[];
 sheet.eachRow((r,i)=>{if(!header){const c=headers.map(h=>{let found=0;r.eachCell((cell,j)=>{if(norm(cell.text)===norm(h))found=j;});return found;});if(c[0]&&c[7]&&c[8]){header=i;cols=c;}return;}
 const cell=(j:number)=>cols[j]?r.getCell(cols[j]):null;const val=(j:number)=>cell(j)?.value;const txt=(j:number)=>cell(j)?.text.trim()??'';
 if([7,8].some(j=>{const x=val(j);return x&&typeof x==='object'&&('formula' in x||'sharedFormula' in x);})||/^total|^subtotal/i.test(txt(0)+' '+txt(2)))return;
 try{const credito=number(val(7)),debito=number(val(8));const d=date(val(0));if(!d){if(credito||debito)warnings.push('Linha '+i+': ajuste sem data — crédito '+credito+' / débito '+debito);else if(txt(0)||txt(2))warnings.push('Linha '+i+': data inválida');return;}
 const vencimento=date(val(1));if(txt(1)&&!vencimento)warnings.push('Linha '+i+': vencimento inválido ('+txt(1)+'); lançamento mantido sem vencimento.');
 rows.push({data_baixa:d,vencimento,contraparte:canonicalCounterpartyName(txt(2)),titulo_parcela:txt(3),documento:txt(4),codigo_plano:txt(5),plano_financeiro:txt(6),credito,debito,saldo_origem:txt(9)?number(val(9)):null,pagina_pdf:txt(10)?number(val(10)):null,linha_origem:i});
 }catch(e){warnings.push('Linha '+i+': '+(e instanceof Error?e.message:'Inválida'));}
 });if(!header)throw new Error('Cabeçalho não encontrado: Data de baixa, Crédito (R$), Débito (R$).');return {rows,warnings};
}
export const totals=(rows:FinancialRow[])=>rows.reduce((a,r)=>({credito:a.credito+Math.round(r.credito*100),debito:a.debito+Math.round(r.debito*100)}),{credito:0,debito:0});
export const rowKey=(r:FinancialRow)=>JSON.stringify(fields.map(k=>k==='credito'?(r.credito_original??r.credito):k==='contraparte'?canonicalCounterpartyName(r.contraparte):r[k]));
export async function exportFinancial(rows:(FinancialRow & {status?:string;pendingAmount?:number;manualId?:string;fpgValor?:number})[]){const wb=new ExcelJS.Workbook();const s=wb.addWorksheet('Movimentações');s.addRow([...headers,"Descrição Controladoria","Natureza","Item orçamento","Situação","Valor pendente (R$)","Valor original FPG (informativo)"]);rows.forEach(r=>s.addRow([...fields.map(k=>r[k]),r.descricao_controladoria,r.categoria_controladoria,r.item_orcamento,r.fpgValor!=null?"FPG • valor original da competência":r.status??"Pago",r.pendingAmount??0,r.fpgValor??null]));const buffer=await wb.xlsx.writeBuffer();const url=URL.createObjectURL(new Blob([buffer as ArrayBuffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download='movimentacoes-financeiras.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

