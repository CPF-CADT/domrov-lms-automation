import { ConfigService } from '@nestjs/config';
import { BakongProvider } from '../src/bakong.provider';

describe('BakongProvider', () => {
  function provider(values: Record<string, string> = {}) {
    return new BakongProvider({ get: jest.fn((key: string) => values[key]) } as unknown as ConfigService);
  }

  it('never issues a payable QR in mock mode', () => {
    expect(() => provider().createPaymentQr({ paymentId: 'payment-1', amount: 2.5, currency: 'USD' }))
      .toThrow('Real KHQR payments require BAKONG_MODE=live');
  });

  it('creates a valid KHQR and MD5 reference in live mode', () => {
    // QR generation is local; these placeholder settings never reach the Bakong API.
    const live = provider({ BAKONG_MODE: 'live', BAKONG_API_URL: 'https://bakong.invalid', BAKONG_TOKEN: 'test-token', BAKONG_BANK_ACCOUNT: 'test_merchant@bkrt' });
    const result = live.createPaymentQr({ paymentId: 'payment-1', amount: 2.5, currency: 'USD' });
    expect(result.qr).toMatch(/^000201/);
    expect(result.qr).toMatch(/6304[0-9A-F]{4}$/);
    expect(result.md5).toHaveLength(32);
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
