import { IsIn } from 'class-validator';

/** Arayüzde seçilebilen para birimleri. */
export const CURRENCIES = ['TRY', 'USD', 'EUR'] as const;

/** Yalnız desteklenen para birimi: uydurma üç harf ("ZZZ") kayda geçip raporların toplamından düşüyordu. */
export const IsCurrency = () => IsIn(CURRENCIES, { message: 'Para birimi TRY, USD ya da EUR olmalı.' });
