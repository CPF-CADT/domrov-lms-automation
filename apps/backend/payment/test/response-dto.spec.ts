import { toAdminTransactionResponse, toCreditPackageResponse, toUserPaymentResponse, toUserTransactionResponse, toWalletResponse } from '../src/response.dto';

describe('Payment HTTP response DTOs', () => {
  it('keeps stable public fields and omits payment/provider secrets', () => {
    const result = toUserPaymentResponse({ id: 'p1', userId: 'u1', creditPackageId: 'pkg', amount: 2, currency: 'USD', status: 'pending', providerReference: 'secret-ref', providerMetadata: { qr: 'secret-qr' } } as any);
    expect(result).toEqual(expect.objectContaining({ id: 'p1', amount: 2, currency: 'USD', status: 'pending' }));
    expect(result).not.toHaveProperty('providerMetadata');
    expect(result).not.toHaveProperty('providerReference');
  });

  it('does not expose transaction metadata or entity-only fields', () => {
    const result = toUserTransactionResponse({ id: 't1', userId: 'u1', amount: 1, type: 'credit', reason: 'purchase', metadata: { providerTransaction: 'secret' } } as any);
    expect(result).toEqual(expect.objectContaining({ id: 't1', amount: 1, type: 'credit', reason: 'purchase' }));
    expect(result).not.toHaveProperty('metadata');
    expect(result).not.toHaveProperty('userId');
  });

  it('normalizes numeric wallet and package fields', () => {
    expect(toWalletResponse({ id: 'w1', userId: 'u1', availableCredits: '4.5', reservedCredits: '1' } as any)).toMatchObject({ availableCredits: 4.5, reservedCredits: 1 });
    expect(toCreditPackageResponse({ id: 'pkg', name: 'Starter', credits: '10', price: '2', currency: 'USD', isActive: true, bonusCredits: '1', sortOrder: 0 } as any)).toMatchObject({ credits: 10, price: 2, bonusCredits: 1 });
  });

  it('removes provider and audit metadata from admin transaction responses', () => {
    const result = toAdminTransactionResponse({ id: 't1', userId: 'u1', amount: '2', transactionType: 'payment', metadata: { adminId: 'a1' }, payment: { providerReference: 'secret', providerMetadata: { qr: 'secret' }, creditPackageId: 'pkg' } });
    expect(result).toMatchObject({ id: 't1', amount: 2, payment: { creditPackageId: 'pkg' } });
    expect(result).not.toHaveProperty('metadata');
    expect(result.payment).not.toHaveProperty('providerMetadata');
    expect(result.payment).not.toHaveProperty('providerReference');
  });
});
