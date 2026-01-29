import { A_PAGE_URL, PAYMENT_TIMEOUT_MINUTES, USE_MOCKS } from "../config";
import { requestJson } from "./http";
import type {
  PaymentMethod,
  PaymentPrepare,
  PaymentStatusResponse,
  VerifyResponse,
  OrderInfo,
} from "../types/payment";

export const buildRedirectUrl = (orderId: string) =>
  `${A_PAGE_URL}?order_id=${encodeURIComponent(orderId)}`;

const buildMockQr = (orderId: string) => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'>
  <rect width='220' height='220' fill='#fff'/>
  <rect x='18' y='18' width='64' height='64' fill='#111'/>
  <rect x='28' y='28' width='44' height='44' fill='#fff'/>
  <rect x='36' y='36' width='28' height='28' fill='#111'/>
  <rect x='138' y='18' width='64' height='64' fill='#111'/>
  <rect x='148' y='28' width='44' height='44' fill='#fff'/>
  <rect x='156' y='36' width='28' height='28' fill='#111'/>
  <rect x='18' y='138' width='64' height='64' fill='#111'/>
  <rect x='28' y='148' width='44' height='44' fill='#fff'/>
  <rect x='36' y='156' width='28' height='28' fill='#111'/>
  <rect x='110' y='110' width='12' height='12' fill='#111'/>
  <rect x='130' y='120' width='12' height='12' fill='#111'/>
  <rect x='150' y='140' width='12' height='12' fill='#111'/>
  <rect x='110' y='150' width='12' height='12' fill='#111'/>
  <text x='110' y='210' font-size='10' text-anchor='middle' fill='#777'>${orderId}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const mockCreateOrder = async (payload: {
  email: string;
  name?: string;
  company?: string;
}): Promise<OrderInfo> => {
  const orderId = `MOCK-${Date.now()}`;
  const expiresAt = new Date(
    Date.now() + PAYMENT_TIMEOUT_MINUTES * 60 * 1000
  ).toISOString();
  return {
    order_id: orderId,
    amount: 9.9,
    currency: "CNY",
    status: "pending",
    expires_at: expiresAt,
  };
};

export const mockPreparePayment = async (
  orderId: string,
  method: PaymentMethod
): Promise<PaymentPrepare> => {
  return {
    qr_code_url: buildMockQr(`${method.toUpperCase()}-${orderId}`),
    pay_url: "https://example.com/mock-pay",
    expires_at: new Date(
      Date.now() + PAYMENT_TIMEOUT_MINUTES * 60 * 1000
    ).toISOString(),
  };
};

export const mockCheckStatus = async (): Promise<PaymentStatusResponse> => {
  const stored = localStorage.getItem("geo_b_mock_status");
  if (!stored) {
    return { status: "pending" };
  }
  return JSON.parse(stored) as PaymentStatusResponse;
};

export const mockVerify = async (orderId: string): Promise<VerifyResponse> => {
  return { ok: true, redirect_url: buildRedirectUrl(orderId) };
};

export const createOrder = async (payload: {
  email: string;
  name?: string;
  company?: string;
}): Promise<OrderInfo> => {
  if (USE_MOCKS) {
    return mockCreateOrder(payload);
  }
  return requestJson<OrderInfo>("/api/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const preparePayment = async (
  orderId: string,
  method: PaymentMethod
): Promise<PaymentPrepare> => {
  if (USE_MOCKS) {
    return mockPreparePayment(orderId, method);
  }
  return requestJson<PaymentPrepare>("/api/payment/prepare", {
    method: "POST",
    body: JSON.stringify({ order_id: orderId, method }),
  });
};

export const checkStatus = async (orderId: string): Promise<PaymentStatusResponse> => {
  if (USE_MOCKS) {
    return mockCheckStatus();
  }
  return requestJson<PaymentStatusResponse>(`/api/payment/status/${orderId}`, {
    method: "GET",
  });
};

export const verifyPayment = async (orderId: string): Promise<VerifyResponse> => {
  if (USE_MOCKS) {
    return mockVerify(orderId);
  }
  return requestJson<VerifyResponse>(`/api/payment/verify/${orderId}`);
};
