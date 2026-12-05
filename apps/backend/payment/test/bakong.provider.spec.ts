import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BakongProvider } from '../src/bakong.provider';

describe('BakongProvider', () => {
  function provider(values: Record<string, string> = {}) {
    return new BakongProvider({ get: jest.fn((key: string) => values[key]) } as unknown as ConfigService);
  }

  it('does not issue payable QR codes in mock mode', () => {
    expect(() => provider().createPaymentQr({ paymentId: 'payment-1', amount: 2.5, currency: 'USD' })).toThrow(ServiceUnavailableException);
  });

  it('uses deterministic sandbox status without live credentials', async () => {
    const unpaid = await provider().checkPaymentByMd5('0123456789abcdef0123456789abcdef');
    expect(unpaid.responseCode).toBe(1);
    const paid = await provider({ BAKONG_MOCK_STATUS: 'PAID' }).checkPaymentByMd5('0123456789abcdef0123456789abcdef');
    expect(paid.responseCode).toBe(0);
    expect(paid.data?.currency).toBe('USD');
  });

  it('supports deterministic short-hash verification hooks', async () => {
    const result = await provider().checkPaymentByHash('mockpaid', 5, 'KHR');
    expect(result.responseCode).toBe(0);
    expect(result.data).toMatchObject({ hash: 'mockpaid', amount: 5, currency: 'KHR' });
  });
});
