import { createHmac, timingSafeEqual } from 'node:crypto';

export function razorpaySettings() {
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  return keyId && secret ? { keyId, secret } : null;
}

export function validPaymentSignature(orderId: string, paymentId: string, signature: string, secret: string) {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

async function request<T>(settings: NonNullable<ReturnType<typeof razorpaySettings>>, path: string, body?: object): Promise<T> {
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${settings.keyId}:${settings.secret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Razorpay request failed.');
  return response.json();
}

export function createRazorpayOrder(settings: NonNullable<ReturnType<typeof razorpaySettings>>, amount: number, receipt: string) {
  return request<{ id: string; amount: number; currency: string }>(settings, 'orders', {
    amount, currency: 'INR', receipt, partial_payment: false,
  });
}

export function fetchRazorpayPayment(settings: NonNullable<ReturnType<typeof razorpaySettings>>, paymentId: string) {
  return request<{ id: string; order_id: string; amount: number; currency: string; status: string; captured: boolean }>(
    settings, 'payments/' + encodeURIComponent(paymentId),
  );
}
