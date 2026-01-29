export type PageStage = "landing" | "form" | "payment" | "success" | "failure";
export type PaymentMethod = "alipay" | "wechat";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired";

export type OrderInfo = {
  order_id: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  expires_at: string;
};

export type PaymentPrepare = {
  qr_code_url?: string;
  pay_url?: string;
  expires_at?: string;
};

export type PaymentStatusResponse = {
  status: PaymentStatus;
  paid_at?: string;
  fail_reason?: string;
};

export type VerifyResponse = {
  ok: boolean;
  redirect_url?: string;
};
