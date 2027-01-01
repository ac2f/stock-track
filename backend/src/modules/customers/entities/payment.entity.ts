import type { Allocation } from '../../../common/money/allocate';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';
import { User } from '../../users/entities/user.entity';
import { BankAccount } from '../../bank-accounts/entities/bank-account.entity';
import { Customer } from './customer.entity';

/**
 * Ödeme (tahsilat/ödeme).
 * İş kuralı (serviste zorunlu kılınır):
 *  - method = cash          → receivedBy (parayı teslim alan/veren çalışan) ZORUNLU.
 *  - method = bank_transfer → bankAccount (hesap) ZORUNLU.
 * Yön:
 *  - INCOMING → müşteriden tahsilat (borç azalır).
 *  - OUTGOING → malzeme sahibine ödeme (alacağı azalır).
 */
@Entity('payments')
// Müşteri ödeme geçmişi (tarihe göre) ve çalışan kasası (yöntem + tahsil durumu).
@Index(['customerId', 'paymentDate'])
@Index(['bankAccountId'])
@Index(['receivedById', 'method', 'settledAt'])
export class Payment extends ShopScopedEntity {
  @ManyToOne(() => Customer, (customer) => customer.payments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ name: 'customer_id' })
  customerId: string;

  @Column({
    type: 'enum',
    enum: PaymentDirection,
    default: PaymentDirection.INCOMING,
  })
  direction: PaymentDirection;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: number;

  // Para birimi (yabancı para ise baz tutara çevrilir).
  @Column({ length: 3, default: 'TRY' })
  currency: string;

  @Column({ name: 'exchange_rate', type: 'numeric', precision: 18, scale: 6, default: 1 })
  exchangeRate: number;

  @Column({ name: 'base_amount', type: 'numeric', precision: 14, scale: 2 })
  baseAmount: number;

  /**
   * KDV'li tahsilat: alınan tutarın içindeki KDV oranı (yüzde). Boşsa tahsilat KDV'siz sayılır.
   * Cari KDV hariç işler: kasaya/bankaya giren `amount` tam kalır, cari yalnız {@link ledgerAmount} kadar düşer.
   */
  @Column({ name: 'vat_rate', type: 'numeric', precision: 5, scale: 2, nullable: true })
  vatRate?: number | null;

  // Cariye işlenen baz tutar (KDV hariç); boşsa `baseAmount` ile aynıdır.
  @Column({ name: 'ledger_amount', type: 'numeric', precision: 14, scale: 2, nullable: true })
  ledgerAmount?: number | null;

  /**
   * Paranın hangi birimdeki borca ne kadar ve hangi kurla düştüğü. Boşsa tahsilat, tamamı hesap birimindeki (TRY)
   * cariye yazılmış tek harekettir (bugüne kadarki bütün kayıtlar).
   */
  @Column({ type: 'jsonb', nullable: true })
  allocations?: Allocation[] | null;

  @Column({ name: 'payment_date', type: 'timestamptz' })
  paymentDate: Date;

  @Column({ type: 'enum', enum: PaymentMethod })
  method: PaymentMethod;

  // Nakit tahsilatta parayı teslim alan çalışan.
  @ManyToOne(() => User, { eager: true, nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'received_by_id' })
  receivedBy?: User;

  @Column({ name: 'received_by_id', type: 'uuid', nullable: true })
  receivedById?: string | null;

  // Havale/EFT'te paranın yatırıldığı banka hesabı.
  @ManyToOne(() => BankAccount, {
    eager: true,
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'bank_account_id' })
  bankAccount?: BankAccount;

  @Column({ name: 'bank_account_id', type: 'uuid', nullable: true })
  bankAccountId?: string | null;

  @Column({ name: 'reference_no', nullable: true })
  referenceNo?: string;

  // Kart ile ödemede paranın geçtiği işletme/POS adı (serbest metin).
  @Column({ name: 'card_business_name', type: 'varchar', nullable: true })
  cardBusinessName?: string | null;

  // Nakit tahsilatın çalışandan işletmeye teslim edildiği (toplu tahsil) an.
  // NULL ise çalışanın üzerinde "tahsil edilmemiş nakit" olarak görünür.
  @Column({ name: 'settled_at', type: 'timestamptz', nullable: true })
  settledAt?: Date | null;

  /** Ödeme sonrası kalan borç (anlık görüntü; hesap birimindeki bakiye). */
  @Column({
    name: 'balance_after',
    type: 'numeric',
    precision: 14,
    scale: 2,
  })
  balanceAfter: number;

  // Bu ödeme bir "borç kapatma" akışıyla mı alındı (kalan fark indirim yazıldı)?
  @Column({ name: 'is_debt_close', type: 'boolean', default: false })
  isDebtClose: boolean;

  @Column({ type: 'varchar', nullable: true })
  note?: string | null;
}
