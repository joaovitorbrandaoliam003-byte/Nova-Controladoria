import { createContext, useContext } from 'react';
export const currentFinancialYear = () => Number(new Intl.DateTimeFormat('en-US',{year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date()));
export const FinancialYearContext = createContext<string>(String(currentFinancialYear()));
export const useFinancialYear = () => useContext(FinancialYearContext);

export const RegistrationYearContext = createContext<string>("all");
export const useRegistrationYear = () => useContext(RegistrationYearContext);
