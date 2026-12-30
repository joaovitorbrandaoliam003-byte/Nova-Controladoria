import type {EncargoReserve,Lancamento} from '../types/construction';
export const reserveCents=(n:number)=>Math.round(Number(n)*100);
export function validReserveBreakdown(value:unknown, amount:number): value is EncargoReserve {
 if(!value||typeof value!=='object')return false;
 const r=value as EncargoReserve;
 if(!Number.isSafeInteger(r.vacationCents)||r.vacationCents<0||!Number.isSafeInteger(r.bonusCents)||r.bonusCents<0||r.vacationCents+r.bonusCents!==reserveCents(amount))return false;
 for(const [date,reference,cents] of [[r.vacationReleasedOn,r.vacationReference,r.vacationCents],[r.bonusReleasedOn,r.bonusReference,r.bonusCents]] as const){
  if(date||reference){if(!cents||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||typeof reference!=='string'||!reference.trim()||reference.length>160)return false;}
 }
 return r.source===undefined||typeof r.source==='string'&&r.source.length<=300;
}
export function reserveAmounts(entry:Pick<Lancamento,'amount'|'reserveBreakdown'>, cutoff?:string){
 const r=entry.reserveBreakdown, total=reserveCents(entry.amount);
 if(!validReserveBreakdown(r, entry.amount))return {total,vacation:0,bonus:0,unclassified:total,released:0,remaining:total};
 const fReleased=!!r.vacationReleasedOn&&(!cutoff||r.vacationReleasedOn<=cutoff), bReleased=!!r.bonusReleasedOn&&(!cutoff||r.bonusReleasedOn<=cutoff);
 const vacation=fReleased?0:r.vacationCents, bonus=bReleased?0:r.bonusCents;
 return {total,vacation,bonus,unclassified:0,released:total-vacation-bonus,remaining:vacation+bonus};
}
