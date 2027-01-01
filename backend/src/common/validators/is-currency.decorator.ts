import { IsIn } from 'class-validator';

import { CURRENCIES } from '../money/currency';

export { CURRENCIES };

/** Yalnız desteklenen para birimi: uydurma üç harf ("ZZZ") kayda geçip raporların toplamından düşüyordu. */
export const IsCurrency = () => IsIn(CURRENCIES, { message: 'Para birimi TRY, USD, EUR ya da GBP olmalı.' });
