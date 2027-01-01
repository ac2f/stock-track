import { createContext, useCallback, useContext } from 'react';
import { formatMoney } from '../../lib/format';

const Unit = createContext('TRY');

/** Raporun birimi: içindeki bütün tutarlar bu birimdedir (sunucu o birimde hesaplar). */
export const ReportUnit = Unit.Provider;

/** Rapor birimindeki tutar yazısı. */
export function useReportMoney(): (n: number | string | null | undefined) => string {
  const currency = useContext(Unit);
  return useCallback((n) => formatMoney(n, currency), [currency]);
}
