export const STORAGE_FORM = "geo_b_form";
export const STORAGE_ORDER = "geo_b_order";
export const STORAGE_PREF = "geo_b_pay_pref";
export const STORAGE_ATTEMPTS = "geo_b_attempts";

export const A_PAGE_URL = "https://georank.com.cn/c948f8c7-825d-489a-802d-6dec928aeb5c";

export const API_BASE_URL = (import.meta as ImportMeta & { env: any }).env.VITE_API_BASE_URL || "";
export const USE_MOCKS = (import.meta as ImportMeta & { env: any }).env.VITE_USE_MOCKS === "true";

export const PAYMENT_TIMEOUT_MINUTES = 15;
export const MAX_RETRIES = 3;
export const MAX_ATTEMPTS = 3;
