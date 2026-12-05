import { CreditPackage, Payment, WalletBalance, WalletTransaction } from './entities';

export interface WalletResponse {
  id: string;
  userId: string;
  availableCredits: number;
  reservedCredits: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CreditPackageResponse {
  id: string;
  name: string;
  description?: string;
  credits: number;
  price: number;
  currency: string;
  isActive: boolean;
  bonusCredits: number;
  sortOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UserTransactionResponse {
  id: string;
  amount: number;
  type: string;
  reason: string;
  referenceId?: string;
  createdAt?: Date;
}

export interface UserPaymentResponse {
  id: string;
  packageName: string;
  amount: number;
  currency: string;
  credits: number;
  status: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AdminTransactionResponse {
  id: string;
  userId: string;
  amount: number;
  date?: Date;
  transactionType: string;
  [key: string]: unknown;
}

export function toWalletResponse(wallet: WalletBalance): WalletResponse {
  return {
    id: wallet.id,
    userId: wallet.userId,
    availableCredits: Number(wallet.availableCredits),
    reservedCredits: Number(wallet.reservedCredits),
    createdAt: wallet.createdAt,
    updatedAt: wallet.updatedAt,
  };
}

export function toCreditPackageResponse(pkg: CreditPackage): CreditPackageResponse {
  return {
    id: pkg.id,
    name: pkg.name,
    description: pkg.description,
    credits: Number(pkg.credits),
    price: Number(pkg.price),
    currency: pkg.currency,
    isActive: pkg.isActive,
    bonusCredits: Number(pkg.bonusCredits ?? 0),
    sortOrder: pkg.sortOrder,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}

export function toUserTransactionResponse(transaction: WalletTransaction): UserTransactionResponse {
  return {
    id: transaction.id,
    amount: Number(transaction.amount),
    type: transaction.type,
    reason: transaction.reason,
    referenceId: transaction.referenceId,
    createdAt: transaction.createdAt,
  };
}

export function toUserPaymentResponse(payment: Payment): UserPaymentResponse {
  return {
    id: payment.id,
    packageName: payment.packageNameSnapshot ?? 'Credit package',
    amount: Number(payment.amount),
    currency: payment.currency,
    credits: Number(payment.creditsSnapshot ?? 0),
    status: payment.status === 'completed' ? 'paid' : payment.status,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

export function toAdminTransactionResponse(transaction: Record<string, any>): AdminTransactionResponse {
  const { metadata: _metadata, providerMetadata: _providerMetadata, providerReference: _providerReference, ...safe } = transaction;
  if (safe.payment && typeof safe.payment === 'object') {
    const { providerMetadata: _nestedMetadata, providerReference: _nestedReference, ...safePayment } = safe.payment;
    safe.payment = safePayment;
  }
  return { ...safe, amount: Number(safe.amount) } as AdminTransactionResponse;
}
