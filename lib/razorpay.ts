import { createHmac, timingSafeEqual } from 'node:crypto';

export function razorpaySettings() {
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  return keyId && secret ? { keyId, secret } : null;
}

export function razorpayWebhookSecret() {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  return secret || null;
}

function validHexSignature(payload: string, signature: string, secret: string) {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export function validPaymentSignature(orderId: string, paymentId: string, signature: string, secret: string) {
  return validHexSignature(`${orderId}|${paymentId}`, signature, secret);
}

export function validWebhookSignature(rawBody: string, signature: string, secret: string) {
  return validHexSignature(rawBody, signature, secret);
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
  if (!response.ok) throw new Error(`Razorpay request failed (${response.status}).`);
  return response.json();
}

export type RazorpayOrder = { id: string; amount: number; currency: string };
export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
};
export type RazorpayRefund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
};

export function createRazorpayOrder(
  settings: NonNullable<ReturnType<typeof razorpaySettings>>,
  amount: number,
  receipt: string,
  notes?: Record<string, string>,
) {
  return request<RazorpayOrder>(settings, 'orders', {
    amount,
    currency: 'INR',
    receipt,
    partial_payment: false,
    ...(notes ? { notes } : {}),
  });
}

export function fetchRazorpayPayment(settings: NonNullable<ReturnType<typeof razorpaySettings>>, paymentId: string) {
  return request<RazorpayPayment>(settings, 'payments/' + encodeURIComponent(paymentId));
}

export function createRazorpayRefund(
  settings: NonNullable<ReturnType<typeof razorpaySettings>>,
  paymentId: string,
  amountPaise?: number,
  notes?: Record<string, string>,
) {
  return request<RazorpayRefund>(settings, 'payments/' + encodeURIComponent(paymentId) + '/refund', {
    ...(typeof amountPaise === 'number' ? { amount: amountPaise } : {}),
    speed: 'normal',
    ...(notes ? { notes } : {}),
  });
}
