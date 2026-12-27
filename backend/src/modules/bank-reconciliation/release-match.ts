import { EntityManager } from 'typeorm';
import { BankTransaction, BankTxMatchType, BankTxStatus } from './entities/bank-transaction.entity';

/**
 * Silinen ödeme/gidere bağlı banka hareketini yeniden "eşleşmedi" yapar. Yoksa hareket,
 * var olmayan bir kayıtla eşleşmiş görünür ve mutabakatta bir daha karşınıza çıkmaz.
 */
export async function releaseBankMatch(
  manager: EntityManager,
  matchType: BankTxMatchType,
  matchId: string,
): Promise<void> {
  await manager.update(
    BankTransaction,
    { matchType, matchId, status: BankTxStatus.MATCHED },
    { status: BankTxStatus.UNMATCHED, matchType: null, matchId: null, matchedById: null, matchedAt: null },
  );
}
