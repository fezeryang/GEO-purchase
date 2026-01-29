import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type PageStage = "landing" | "form" | "payment" | "success" | "failure";
type PaymentMethod = "alipay" | "wechat";
type PaymentStatus = "pending" | "paid" | "failed" | "expired";

type OrderInfo = {
  order_id: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  expires_at: string;
};

type PaymentPrepare = {
  qr_code_url?: string;
  pay_url?: string;
  expires_at?: string;
};

type PaymentStatusResponse = {
  status: PaymentStatus;
  paid_at?: string;
  fail_reason?: string;
};

type VerifyResponse = {
  ok: boolean;
  redirect_url?: string;
};

const STORAGE_FORM = "geo_b_form";
const STORAGE_ORDER = "geo_b_order";
const STORAGE_PREF = "geo_b_pay_pref";
const STORAGE_ATTEMPTS = "geo_b_attempts";

const A_PAGE_URL =
  "https://georank.com.cn/c948f8c7-825d-489a-802d-6dec928aeb5c";

const API_BASE_URL = (import.meta as ImportMeta & { env: any }).env
  .VITE_API_BASE_URL || "";
const USE_MOCKS =
  (import.meta as ImportMeta & { env: any }).env.VITE_USE_MOCKS === "true";

const PAYMENT_TIMEOUT_MINUTES = 15;
const MAX_RETRIES = 3;
const MAX_ATTEMPTS = 3;

const buildRedirectUrl = (orderId: string) =>
  `${A_PAGE_URL}?order_id=${encodeURIComponent(orderId)}`;

const timeout = (ms: number) =>
  new Promise((_, reject) =>
    setTimeout(() => reject(new Error("请求超时，请重试")), ms)
  );

const safeJson = async (res: Response) => {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    return { raw: text };
  }
};

const requestJson = async <T,>(
  path: string,
  options: RequestInit = {},
  retries = MAX_RETRIES
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = (await Promise.race([
        fetch(`${API_BASE_URL}${path}`, {
          headers: {
            "Content-Type": "application/json",
            ...(options.headers || {}),
          },
          ...options,
        }),
        timeout(10000),
      ])) as Response;

      if (!response.ok) {
        const body = await safeJson(response);
        throw new Error(body?.message || "请求失败，请稍后重试");
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError;
};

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

const mockCreateOrder = async (payload: {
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

const mockPreparePayment = async (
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

const mockCheckStatus = async (): Promise<PaymentStatusResponse> => {
  const stored = localStorage.getItem("geo_b_mock_status");
  if (!stored) {
    return { status: "pending" };
  }
  return JSON.parse(stored) as PaymentStatusResponse;
};

const mockVerify = async (orderId: string): Promise<VerifyResponse> => {
  return { ok: true, redirect_url: buildRedirectUrl(orderId) };
};

const getStoredAttempts = () => {
  const raw = localStorage.getItem(STORAGE_ATTEMPTS);
  return raw ? Number(raw) : 0;
};

const setStoredAttempts = (count: number) => {
  localStorage.setItem(STORAGE_ATTEMPTS, String(count));
};

const clearStoredAttempts = () => {
  localStorage.removeItem(STORAGE_ATTEMPTS);
};

const parseStoredOrder = () => {
  const raw = localStorage.getItem(STORAGE_ORDER);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OrderInfo;
  } catch (error) {
    return null;
  }
};

const isOrderExpired = (order?: OrderInfo | null) => {
  if (!order?.expires_at) return true;
  return new Date(order.expires_at).getTime() <= Date.now();
};

const App: React.FC = () => {
  const [stage, setStage] = useState<PageStage>("landing");
  const [formExpanded, setFormExpanded] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    name: "",
    company: "",
  });
  const [method, setMethod] = useState<PaymentMethod>("alipay");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderInfo | null>(null);
  const [paymentInfo, setPaymentInfo] = useState<PaymentPrepare | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resumePrompt, setResumePrompt] = useState(false);
  const [networkStatus, setNetworkStatus] = useState(
    navigator.onLine ? "online" : "offline"
  );

  const pollingRef = useRef<number | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  const logos = useMemo(() => {
    const files = Array.from({ length: 18 }, (_, i) => `logo (${i + 1}).png`);
    return files.map((file) =>
      new URL(`../logos/${file}`, import.meta.url).toString()
    );
  }, []);

  const logoLoop = useMemo(() => [...logos, ...logos], [logos]);

  const resetPolling = () => {
    if (pollingRef.current) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  };

  const saveForm = (nextForm: typeof formData) => {
    localStorage.setItem(STORAGE_FORM, JSON.stringify(nextForm));
  };

  const saveOrder = (nextOrder: OrderInfo) => {
    localStorage.setItem(STORAGE_ORDER, JSON.stringify(nextOrder));
  };

  const clearOrder = () => {
    localStorage.removeItem(STORAGE_ORDER);
    setOrder(null);
  };

  const updateCountdown = useCallback((expiresAt?: string) => {
    if (!expiresAt) return;
    const diff = Math.max(
      0,
      Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
    );
    setCountdown(diff);
  }, []);

  const handleNetworkChange = useCallback(() => {
    setNetworkStatus(navigator.onLine ? "online" : "offline");
  }, []);

  const formatCountdown = (value: number) => {
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  };

  const createOrder = async () => {
    if (USE_MOCKS) {
      return mockCreateOrder(formData);
    }
    return requestJson<OrderInfo>("/api/orders", {
      method: "POST",
      body: JSON.stringify(formData),
    });
  };

  const preparePayment = async (orderId: string) => {
    if (USE_MOCKS) {
      return mockPreparePayment(orderId, method);
    }
    return requestJson<PaymentPrepare>("/api/payment/prepare", {
      method: "POST",
      body: JSON.stringify({ order_id: orderId, method }),
    });
  };

  const checkStatus = async (orderId: string) => {
    if (USE_MOCKS) {
      return mockCheckStatus();
    }
    return requestJson<PaymentStatusResponse>(
      `/api/payment/status/${orderId}`,
      {
        method: "GET",
      }
    );
  };

  const verifyPayment = async (orderId: string) => {
    if (USE_MOCKS) {
      return mockVerify(orderId);
    }
    return requestJson<VerifyResponse>(`/api/payment/verify/${orderId}`);
  };

  const startPolling = useCallback(
    (orderId: string) => {
      resetPolling();
      pollingRef.current = window.setInterval(async () => {
        try {
          const status = await checkStatus(orderId);
          if (status.status === "paid") {
            resetPolling();
            const verify = await verifyPayment(orderId);
            if (verify.ok) {
              clearStoredAttempts();
              setStage("success");
              window.setTimeout(() => {
                window.location.href =
                  verify.redirect_url || buildRedirectUrl(orderId);
              }, 800);
            }
          }
          if (status.status === "failed") {
            resetPolling();
            setError(status.fail_reason || "支付失败，请重试或更换方式");
            setStage("failure");
          }
          if (status.status === "expired") {
            resetPolling();
            setError("订单已超时，请重新发起支付");
            setStage("failure");
            clearOrder();
          }
        } catch (pollError) {
          setError("支付状态查询失败，请检查网络后重试");
        }
      }, 3000);
    },
    [clearOrder]
  );

  const handlePurchaseClick = () => {
    setStage("form");
    setFormExpanded(true);
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSubmit = async () => {
    setError(null);
    if (!formData.email) {
      setError("请填写邮箱以接收报告通知");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      setError("邮箱格式不正确，请重新输入");
      return;
    }
    if (!agree) {
      setError("请先同意服务条款");
      return;
    }
    const attempts = getStoredAttempts();
    if (attempts >= MAX_ATTEMPTS) {
      setError("尝试次数过多，请稍后再试");
      return;
    }
    setIsSubmitting(true);
    try {
      const createdOrder = await createOrder();
      const prepared = await preparePayment(createdOrder.order_id);
      setOrder(createdOrder);
      setPaymentInfo(prepared);
      setStage("payment");
      saveOrder(createdOrder);
      setStoredAttempts(attempts + 1);
      updateCountdown(createdOrder.expires_at || prepared.expires_at);
      startPolling(createdOrder.order_id);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "提交失败，请稍后重试"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResume = () => {
    const storedOrder = parseStoredOrder();
    if (storedOrder && !isOrderExpired(storedOrder)) {
      setOrder(storedOrder);
      setFormExpanded(true);
      setStage("payment");
      startPolling(storedOrder.order_id);
      updateCountdown(storedOrder.expires_at);
    }
    setResumePrompt(false);
  };

  const handleDiscard = () => {
    clearOrder();
    clearStoredAttempts();
    setResumePrompt(false);
  };

  const handleRestart = () => {
    setStage("form");
    setPaymentInfo(null);
    setError(null);
  };

  useEffect(() => {
    const storedForm = localStorage.getItem(STORAGE_FORM);
    if (storedForm) {
      try {
        const parsed = JSON.parse(storedForm);
        setFormData(parsed);
      } catch (error) {
        localStorage.removeItem(STORAGE_FORM);
      }
    }
    const storedMethod = localStorage.getItem(STORAGE_PREF) as PaymentMethod;
    if (storedMethod === "alipay" || storedMethod === "wechat") {
      setMethod(storedMethod);
    }
    const storedOrder = parseStoredOrder();
    if (storedOrder && !isOrderExpired(storedOrder)) {
      setResumePrompt(true);
    }
  }, []);

  useEffect(() => {
    saveForm(formData);
  }, [formData]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREF, method);
  }, [method]);

  useEffect(() => {
    if (!order?.expires_at) return;
    updateCountdown(order.expires_at);
    const timer = window.setInterval(() => {
      updateCountdown(order.expires_at);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order, updateCountdown]);

  useEffect(() => {
    if (stage === "payment" && countdown === 0 && order) {
      setError("订单已超时，请重新发起支付");
      setStage("failure");
      clearOrder();
      resetPolling();
    }
  }, [countdown, order, stage]);

  useEffect(() => {
    window.addEventListener("online", handleNetworkChange);
    window.addEventListener("offline", handleNetworkChange);
    return () => {
      window.removeEventListener("online", handleNetworkChange);
      window.removeEventListener("offline", handleNetworkChange);
    };
  }, [handleNetworkChange]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("active");
          }
        });
      },
      { threshold: 0.1 }
    );
    document.querySelectorAll(".reveal-element").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!heroRef.current || !stickyRef.current) return;
    const footerObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            stickyRef.current?.classList.add("visible");
          } else {
            stickyRef.current?.classList.remove("visible");
          }
        });
      },
      { threshold: 0 }
    );
    footerObserver.observe(heroRef.current);
    return () => footerObserver.disconnect();
  }, []);

  useEffect(() => () => resetPolling(), []);

  const mockControls = USE_MOCKS ? (
    <div className="mt-4 flex flex-wrap gap-3 text-xs">
      <button
        type="button"
        className="px-3 py-2 border border-neutral-300 rounded-full hover:bg-neutral-50"
        onClick={() =>
          localStorage.setItem(
            "geo_b_mock_status",
            JSON.stringify({ status: "paid" })
          )
        }
      >
        模拟支付成功
      </button>
      <button
        type="button"
        className="px-3 py-2 border border-neutral-300 rounded-full hover:bg-neutral-50"
        onClick={() =>
          localStorage.setItem(
            "geo_b_mock_status",
            JSON.stringify({ status: "failed", fail_reason: "余额不足" })
          )
        }
      >
        模拟支付失败
      </button>
      <button
        type="button"
        className="px-3 py-2 border border-neutral-300 rounded-full hover:bg-neutral-50"
        onClick={() => localStorage.removeItem("geo_b_mock_status")}
      >
        清除模拟状态
      </button>
    </div>
  ) : null;

  return (
    <div className="relative">
      <svg className="noise-overlay">
        <filter id="noiseFilter">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#noiseFilter)" />
      </svg>

      <nav className="fixed top-0 w-full z-40 bg-white/80 backdrop-blur-md border-b border-black/5">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="font-heading font-black text-xl tracking-tighter">
            GEO<span className="text-red-600">.AI</span>
          </div>
          <button
            type="button"
            onClick={handlePurchaseClick}
            className="hidden md:block px-5 py-2 bg-black text-white text-sm font-semibold hover:bg-neutral-800 transition-colors btn-click-effect"
          >
            立即购买
          </button>
        </div>
      </nav>

      {networkStatus !== "online" && (
        <div className="fixed top-16 left-0 right-0 z-50 bg-yellow-100 text-yellow-900 text-sm px-4 py-2 text-center">
          当前网络不可用，已进入离线状态
        </div>
      )}

      <main className="pt-24 pb-32">
        <section
          id="hero"
          ref={heroRef}
          className="max-w-7xl mx-auto px-6 min-h-[90vh] flex flex-col md:flex-row items-center justify-between gap-16 py-20"
        >
          <div className="md:w-1/2 space-y-8 z-10">
            <div className="inline-block px-3 py-1 bg-neutral-100 border border-neutral-200 rounded-full text-xs font-mono text-neutral-600 mb-2 reveal-element">
              // GEO REPORT IN 3 STEPS
            </div>
            <h1 className="text-5xl md:text-7xl font-black leading-[1.1] reveal-element delay-100">
              9.9 元获取<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-neutral-900 via-neutral-600 to-neutral-900">
                专属 GEO 报告
              </span>
            </h1>
            <p className="text-lg md:text-xl text-neutral-500 max-w-lg leading-relaxed reveal-element delay-200">
              30 秒内理解 GEO 为你带来的增量机会，支付后自动跳转生成报告。
              报告包含品牌可见度、竞品对比与优化建议。
            </p>
            <div className="flex flex-wrap gap-3 text-sm text-neutral-500 reveal-element delay-200">
              <span className="px-3 py-1 border border-neutral-200 rounded-full">3 步完成购买</span>
              <span className="px-3 py-1 border border-neutral-200 rounded-full">15 分钟有效</span>
              <span className="px-3 py-1 border border-neutral-200 rounded-full">支付后即刻跳转</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 pt-4 reveal-element delay-300">
              <button
                type="button"
                onClick={handlePurchaseClick}
                className="px-8 py-4 bg-black text-white font-bold text-lg hover:bg-neutral-800 transition-all btn-click-effect shadow-xl shadow-neutral-200"
              >
                立即购买
              </button>
              <button
                type="button"
                onClick={() =>
                  document.getElementById("flow")?.scrollIntoView({ behavior: "smooth" })
                }
                className="px-8 py-4 bg-white border border-neutral-200 text-black font-bold text-lg hover:bg-neutral-50 transition-all btn-click-effect"
              >
                了解流程
              </button>
            </div>
          </div>

          <div className="md:w-1/2 relative h-[500px] w-full flex items-center justify-center reveal-element delay-200">
            <div className="absolute inset-0 bg-gradient-to-tr from-blue-50 to-orange-50 rounded-full opacity-60 blur-3xl"></div>
            <svg viewBox="0 0 400 400" className="w-full h-full geo-shape drop-shadow-2xl">
              <defs>
                <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" style={{ stopColor: "#111", stopOpacity: 1 }} />
                  <stop offset="100%" style={{ stopColor: "#555", stopOpacity: 1 }} />
                </linearGradient>
              </defs>
              <circle cx="200" cy="200" r="60" fill="url(#grad1)" />
              <circle
                cx="200"
                cy="200"
                r="120"
                stroke="#000"
                strokeWidth="2"
                fill="none"
                opacity="0.1"
                strokeDasharray="10 10"
              />
              <circle
                cx="200"
                cy="200"
                r="160"
                stroke="#000"
                strokeWidth="1"
                fill="none"
                opacity="0.05"
              />
              <g className="geo-shape" style={{ animationDuration: "8s" }}>
                <circle cx="320" cy="200" r="20" fill="#FF3B30" />
                <line x1="260" y1="200" x2="300" y2="200" stroke="#000" strokeWidth="2" />
              </g>
              <g
                className="geo-shape"
                style={{ animationDuration: "12s", animationDirection: "reverse" }}
              >
                <rect x="100" y="80" width="40" height="40" fill="#fff" stroke="#000" strokeWidth="2" />
                <line
                  x1="140"
                  y1="120"
                  x2="180"
                  y2="160"
                  stroke="#000"
                  strokeWidth="1"
                  strokeDasharray="4"
                />
              </g>
            </svg>
          </div>
        </section>

        <section id="trust" className="max-w-7xl mx-auto px-6 py-24">
          <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-12 mb-12">
            <div className="max-w-2xl">
              <h2 className="text-3xl md:text-5xl font-black mb-6 reveal-element">
                让信任在 30 秒内建立
              </h2>
              <p className="text-lg text-neutral-500 reveal-element delay-100">
                超过 300+ 网站已生成 GEO 报告，我们只用真实数据说话。
              </p>
            </div>
            <div className="flex gap-6 text-sm">
              <div className="px-6 py-3 bg-white border border-neutral-200 rounded-full shadow-sm">
                4.8/5 客户评分
              </div>
              <div className="px-6 py-3 bg-white border border-neutral-200 rounded-full shadow-sm">
                7 天退款保障
              </div>
            </div>
          </div>

          <div className="logo-wall rounded-2xl">
            <div className="logo-track py-4">
              {logoLoop.map((src, index) => (
                <div className="logo-item" key={`${src}-${index}`}>
                  <img src={src} alt={`合作伙伴 ${index + 1}`} loading="lazy" />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="value" className="max-w-7xl mx-auto px-6 py-32">
          <div className="mb-20 max-w-2xl">
            <h2 className="text-3xl md:text-5xl font-black mb-6 reveal-element">
              报告涵盖的关键价值
            </h2>
            <p className="text-lg text-neutral-500 reveal-element delay-100">
              3 个维度快速判断你的品牌在 AI 搜索结果中的竞争力。
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 md:grid-rows-2 gap-8 h-auto">
            <div className="md:col-span-1 md:row-span-2 bento-card p-10 flex flex-col justify-between reveal-element delay-100 relative overflow-hidden group min-h-[400px]">
              <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity">
                <svg width="140" height="140" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
                </svg>
              </div>
              <div>
                <div className="font-mono text-xs text-neutral-400 mb-6">01. VISIBILITY</div>
                <h3 className="text-3xl font-bold mb-6 leading-tight">品牌可见度分析</h3>
                <p className="text-neutral-600 leading-relaxed text-lg">
                  评估你的品牌在 ChatGPT、Perplexity 等主流 AI 模型回答中的曝光频次。我们会分析你的品牌是否被列为首选推荐，并识别潜在的增长机会。
                </p>
              </div>
              <div className="mt-10 pt-10 border-t border-neutral-100">
                <ul className="space-y-4">
                  <li className="flex items-center text-base font-semibold text-neutral-800">
                    <span className="w-2.5 h-2.5 bg-green-500 rounded-full mr-4"></span>
                    核心提及率统计
                  </li>
                  <li className="flex items-center text-base font-semibold text-neutral-800">
                    <span className="w-2.5 h-2.5 bg-green-500 rounded-full mr-4"></span>
                    推荐权重深度分析
                  </li>
                </ul>
              </div>
            </div>

            <div className="md:col-span-2 bento-card p-10 flex flex-col md:flex-row items-center gap-10 reveal-element delay-200">
              <div className="flex-1">
                <div className="font-mono text-xs text-neutral-400 mb-4">02. COMPETITION</div>
                <h3 className="text-3xl font-bold mb-4 leading-tight">竞品对比与空位</h3>
                <p className="text-neutral-600 text-lg leading-relaxed">
                  直观展示竞争对手在 AI 搜索中的优势领域，并为你寻找尚未被占领的语意空位，实现精准流量拦截。
                </p>
              </div>
              <div className="w-full md:w-2/5 bg-neutral-50 rounded-xl border border-neutral-100 p-6 font-mono text-sm text-neutral-500 shadow-inner">
                &gt; Competitor A: 85% 提及<br />
                &gt; Your Brand: <span className="bg-yellow-100 text-black font-bold px-1.5 rounded">正在超越</span><br />
                &gt; Opportunity: 发现 3 个蓝海关键词
              </div>
            </div>

            <div className="md:col-span-2 bento-card p-10 bg-neutral-900 text-white reveal-element delay-300 relative overflow-hidden">
              <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center h-full gap-8">
                <div className="max-w-md">
                  <div className="font-mono text-xs text-neutral-400 mb-4">03. ACTION PLAN</div>
                  <h3 className="text-3xl font-bold mb-4 leading-tight">可执行优化建议</h3>
                  <p className="text-neutral-400 text-lg leading-relaxed">
                    不仅告诉你现状，更提供具体的优化路径：从内容重构到结构化数据注入，助你快速占领 AI 认知高地。
                  </p>
                </div>
                <div className="p-4 border border-neutral-700 rounded-full">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </div>
              </div>
              <div className="absolute -right-10 -bottom-10 w-56 h-56 bg-neutral-800 rounded-full opacity-50 blur-3xl"></div>
            </div>
          </div>
        </section>

        <section id="purchase" className="max-w-7xl mx-auto px-6 py-32 border-t border-neutral-200">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-start">
            <div>
              <div className="text-sm font-mono text-neutral-500 mb-6 uppercase tracking-widest">仅需 ¥9.9</div>
              <h2 className="text-3xl md:text-5xl font-black mb-8 leading-tight">3 步完成购买</h2>
              <p className="text-lg text-neutral-500 mb-12 leading-relaxed">
                选择支付方式后自动生成二维码，支付成功即跳转到 A 页面。
              </p>
              <ul className="space-y-6 text-lg">
                <li className="flex items-start gap-4">
                  <span className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm shrink-0 mt-0.5">
                    1
                  </span>
                  填写邮箱与基本信息
                </li>
                <li className="flex items-start gap-4">
                  <span className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm shrink-0 mt-0.5">
                    2
                  </span>
                  选择支付宝或微信支付
                </li>
                <li className="flex items-start gap-4">
                  <span className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center text-sm shrink-0 mt-0.5">
                    3
                  </span>
                  支付完成自动跳转到报告生成页
                </li>
              </ul>
            </div>

            <div
              ref={formRef}
              className="bento-card p-10 reveal-element delay-100"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 mb-10 pb-10 border-b border-neutral-100">
                <div>
                  <h3 className="text-3xl font-bold mb-1">立即购买</h3>
                  <p className="text-sm text-neutral-500">支付后 15 分钟内有效</p>
                </div>
                <div className="sm:text-right">
                  <div className="text-sm text-neutral-400 mb-1">支付金额</div>
                  <div className="text-4xl font-black text-red-600">¥9.9</div>
                </div>
              </div>

              {!formExpanded ? (
                <div className="space-y-4">
                  <p className="text-sm text-neutral-500">
                    点击下方按钮展开购买表单，填写邮箱并选择支付方式。
                  </p>
                  <button
                    type="button"
                    onClick={handlePurchaseClick}
                    className="w-full py-3 bg-black text-white font-bold hover:bg-neutral-800 transition-colors btn-click-effect"
                  >
                    展开购买表单
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">
                      邮箱 (必填)
                    </label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(event) =>
                        setFormData({ ...formData, email: event.target.value })
                      }
                      className="w-full px-4 py-2 border border-neutral-200 rounded focus:ring-2 focus:ring-black focus:border-transparent outline-none transition-all"
                      placeholder="name@company.com"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">
                      姓名 (可选)
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(event) =>
                        setFormData({ ...formData, name: event.target.value })
                      }
                      className="w-full px-4 py-2 border border-neutral-200 rounded focus:ring-2 focus:ring-black focus:border-transparent outline-none transition-all"
                      placeholder="您的称呼"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1">
                      公司 (可选)
                    </label>
                    <input
                      type="text"
                      value={formData.company}
                      onChange={(event) =>
                        setFormData({ ...formData, company: event.target.value })
                      }
                      className="w-full px-4 py-2 border border-neutral-200 rounded focus:ring-2 focus:ring-black focus:border-transparent outline-none transition-all"
                      placeholder="公司名称"
                    />
                  </div>

                  <div>
                    <div className="text-sm font-medium text-neutral-700 mb-2">支付方式</div>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setMethod("alipay")}
                        className={`px-4 py-3 border rounded text-sm font-semibold transition-all ${
                          method === "alipay"
                            ? "border-black bg-black text-white"
                            : "border-neutral-200 bg-white text-neutral-700"
                        }`}
                      >
                        支付宝
                      </button>
                      <button
                        type="button"
                        onClick={() => setMethod("wechat")}
                        className={`px-4 py-3 border rounded text-sm font-semibold transition-all ${
                          method === "wechat"
                            ? "border-black bg-black text-white"
                            : "border-neutral-200 bg-white text-neutral-700"
                        }`}
                      >
                        微信支付
                      </button>
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-sm text-neutral-500">
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(event) => setAgree(event.target.checked)}
                      className="mt-1"
                    />
                    我已阅读并同意
                    <a
                      href="#"
                      className="text-neutral-900 font-medium underline"
                    >
                      服务条款
                    </a>
                  </label>

                  {error && (
                    <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2 rounded">
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    className="w-full py-3 bg-black text-white font-bold hover:bg-neutral-800 transition-colors btn-click-effect"
                  >
                    {isSubmitting ? "处理中..." : "确认支付"}
                  </button>

                  <div className="text-xs text-neutral-400">
                    {USE_MOCKS ? "当前为 Mock 模式" : "支付由后端完成验签"}
                  </div>
                </div>
              )}
            </div>
          </div>

          {order && (stage === "payment" || stage === "failure" || stage === "success") && (
            <div className="mt-10 bento-card p-8">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div>
                  <div className="text-sm text-neutral-500">订单号</div>
                  <div className="text-lg font-semibold">{order.order_id}</div>
                  <div className="text-sm text-neutral-500 mt-2">
                    支付倒计时：
                    <span className="font-mono text-neutral-900">
                      {formatCountdown(countdown)}
                    </span>
                  </div>
                </div>
                <div className="text-sm text-neutral-500">
                  支付状态：
                  <span className="text-neutral-900">
                    {stage === "failure"
                      ? "支付失败"
                      : stage === "success"
                      ? "支付成功"
                      : "等待支付"}
                  </span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-neutral-50 border border-neutral-200 rounded p-6 flex items-center justify-center">
                  {paymentInfo?.qr_code_url ? (
                    <img
                      src={paymentInfo.qr_code_url}
                      alt="支付二维码"
                      className="w-48 h-48"
                    />
                  ) : (
                    <div className="text-sm text-neutral-500">二维码生成中...</div>
                  )}
                </div>
                <div className="space-y-4">
                  <div className="text-sm text-neutral-500">
                    请使用 {method === "alipay" ? "支付宝" : "微信"} 扫码完成支付。
                  </div>
                  {paymentInfo?.pay_url && (
                    <a
                      href={paymentInfo.pay_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-900 underline"
                    >
                      或点击打开支付页面
                    </a>
                  )}
                  {paymentInfo?.qr_code_url && (
                    <a
                      href={paymentInfo.qr_code_url}
                      download
                      className="inline-flex items-center gap-2 text-sm text-neutral-600"
                    >
                      保存二维码图片
                    </a>
                  )}
                  {mockControls}
                </div>
              </div>

              {stage === "failure" && (
                <div className="mt-6 flex flex-col md:flex-row md:items-center gap-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded">
                  <div className="flex-1">{error || "支付失败，请重试"}</div>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="px-4 py-2 bg-black text-white rounded"
                  >
                    重新支付
                  </button>
                </div>
              )}

              {stage === "success" && (
                <div className="mt-6 bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded">
                  支付成功，正在跳转到报告生成页面...
                </div>
              )}
            </div>
          )}
        </section>

        <section id="flow" className="max-w-7xl mx-auto px-6 py-24 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-red-50 rounded-full opacity-30 blur-3xl -translate-y-1/2 translate-x-1/2"></div>
          <div className="mb-14">
            <h2 className="text-3xl md:text-4xl font-black reveal-element">支付后会发生什么？</h2>
            <div className="h-1 w-20 bg-red-600 mt-6 reveal-element delay-100"></div>
            <p className="text-neutral-500 mt-6 max-w-xl reveal-element delay-100">
              支付成功后系统会自动跳转到 A 页面，继续填写需求并生成报告。整个过程全自动化，无需等待人工审核。
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative z-10">
            {[
              { title: "支付成功", desc: "实时到账校验" },
              { title: "自动跳转", desc: "毫秒级重定向" },
              { title: "填写需求", desc: "定制化参数输入" },
              { title: "生成报告", desc: "AI 深度全量分析" },
            ].map((item, index) => (
              <div key={item.title} className="bento-card p-6 reveal-element group">
                <div className="text-sm font-mono text-neutral-400 mb-4 flex items-center">
                  <span className="w-2 h-2 bg-red-600 rounded-full mr-2 opacity-0 group-hover:opacity-100 transition-opacity"></span>
                  STEP 0{index + 1}
                </div>
                <div className="text-lg font-bold mb-1">{item.title}</div>
                <div className="text-sm text-neutral-500">{item.desc}</div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <div
        ref={stickyRef}
        id="stickyFooter"
        className="fixed bottom-0 left-0 w-full bg-white/90 backdrop-blur-lg border-t border-neutral-200 py-4 px-6 z-50 sticky-bar shadow-[0_-5px_20px_rgba(0,0,0,0.05)]"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="hidden md:block">
            <div className="text-sm font-bold text-neutral-900">准备好生成 GEO 报告了吗？</div>
            <div className="text-xs text-neutral-500">9.9 元，1 分钟内完成支付</div>
          </div>
          <div className="flex items-center gap-4 w-full md:w-auto justify-between md:justify-end">
            <span className="md:hidden text-sm font-bold">限时 9.9 元</span>
            <button
              type="button"
              onClick={handlePurchaseClick}
              className="px-6 py-3 bg-red-600 text-white font-bold text-sm hover:bg-red-700 transition-colors rounded-sm btn-click-effect shadow-lg shadow-red-200"
            >
              立即购买
            </button>
          </div>
        </div>
      </div>

      {resumePrompt && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setResumePrompt(false)}
          ></div>
          <div className="relative bg-white w-[90%] max-w-md p-8 shadow-2xl rounded-lg border border-neutral-100">
            <h3 className="text-xl font-bold mb-2">检测到未完成订单</h3>
            <p className="text-sm text-neutral-500 mb-6">
              是否继续之前的支付流程？订单有效期 15 分钟。
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleResume}
                className="flex-1 py-2 bg-black text-white font-semibold rounded"
              >
                继续支付
              </button>
              <button
                type="button"
                onClick={handleDiscard}
                className="flex-1 py-2 border border-neutral-200 text-neutral-700 font-semibold rounded"
              >
                放弃订单
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
