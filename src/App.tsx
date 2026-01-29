import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import geoLogo from "./assets/GEO.png";
import { PageStage, PaymentMethod, PaymentStatus, OrderInfo, PaymentPrepare, PaymentStatusResponse, VerifyResponse } from "./types/payment";
import { STORAGE_FORM, STORAGE_ORDER, STORAGE_PREF, STORAGE_ATTEMPTS, MAX_ATTEMPTS, USE_MOCKS } from "./config";
import { createOrder as createOrderApi, preparePayment as preparePaymentApi, checkStatus as checkStatusApi, verifyPayment as verifyPaymentApi, buildRedirectUrl } from "./services/payment";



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
    return createOrderApi(formData);
  };

  const preparePayment = async (orderId: string) => {
    return preparePaymentApi(orderId, method);
  };

  const checkStatus = async (orderId: string) => {
    return checkStatusApi(orderId);
  };

  const verifyPayment = async (orderId: string) => {
    return verifyPaymentApi(orderId);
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
          <img src={geoLogo} alt="GEO.AI" className="h-10 w-auto" />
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
            <h1 className="text-5xl md:text-7xl font-black leading-[1.1] reveal-element delay-100">
              仅需 ¥9.9，破解品牌在<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-neutral-900 via-neutral-600 to-neutral-900">
                AI 搜索时代的增长密码
              </span>
            </h1>
            <p className="text-lg md:text-xl text-neutral-500 max-w-lg leading-relaxed reveal-element delay-200">
              30 秒内理解 GEO 为你带来的增量机会，支付后自动跳转生成报告。
              报告包含品牌可见度、竞品对比与优化建议。
            </p>
            <div className="flex flex-col sm:flex-row gap-4 pt-4 reveal-element delay-300">
              <button
                type="button"
                onClick={handlePurchaseClick}
                className="px-8 py-4 bg-black text-white font-bold text-lg hover:bg-neutral-800 transition-all btn-click-effect shadow-xl shadow-neutral-200"
              >
                立即购买
              </button>
            </div>
          </div>

          <div className="md:w-1/2 relative h-[625px] w-full flex items-center justify-center reveal-element delay-200">
            <div className="absolute inset-0 bg-gradient-to-tr from-blue-50 to-orange-50 rounded-full opacity-60 blur-3xl"></div>
            {/* 报告预览 Mockup */}
            <div className="relative w-full max-w-md aspect-[4/3] bg-white rounded-2xl shadow-[0_20px_40px_rgba(0,0,0,0.1)] border border-neutral-100 overflow-hidden transform hover:scale-[1.02] transition-transform duration-500 group">
              {/* 顶部装饰条 */}
              <div className="bg-neutral-900 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-white rounded-sm flex items-center justify-center">
                    <img src={geoLogo} alt="G" className="w-4 h-4 object-contain" />
                  </div>
                  <span className="text-white text-[13px] font-bold tracking-widest uppercase">GEO Analysis Report</span>
                </div>
                <div className="text-[13px] text-neutral-400 font-mono">CONFIDENTIAL // AI INSIGHTS</div>
              </div>
              
              {/* 报告主体内容 */}
              <div className="p-8 space-y-8">
                <div className="space-y-3">
                  <div className="h-6 bg-neutral-900 rounded-sm w-3/4"></div>
                  <div className="h-4 bg-neutral-100 rounded-sm w-1/2"></div>
                </div>
                
                {/* 模拟图表区域 */}
                <div className="relative pt-4 flex items-end gap-3 h-32 border-b border-neutral-100">
                  <div className="flex-1 bg-neutral-900 rounded-t-sm transition-all duration-1000 group-hover:h-[80%]" style={{ height: '60%' }}></div>
                  <div className="flex-1 bg-neutral-400 rounded-t-sm transition-all duration-1000 group-hover:h-[95%]" style={{ height: '85%' }}></div>
                  <div className="flex-1 bg-neutral-200 rounded-t-sm transition-all duration-1000 group-hover:h-[60%]" style={{ height: '45%' }}></div>
                  <div className="flex-1 bg-neutral-600 rounded-t-sm transition-all duration-1000 group-hover:h-[85%]" style={{ height: '70%' }}></div>
                  <div className="flex-1 bg-neutral-100 rounded-t-sm transition-all duration-1000 group-hover:h-[100%]" style={{ height: '95%' }}></div>
                  
                  {/* 图表装饰线 */}
                  <div className="absolute inset-0 flex flex-col justify-between py-2 pointer-events-none">
                    <div className="w-full h-[1px] bg-neutral-50"></div>
                    <div className="w-full h-[1px] bg-neutral-50"></div>
                    <div className="w-full h-[1px] bg-neutral-50"></div>
                  </div>
                </div>
                
                {/* 关键指标展示 */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-100 group-hover:border-neutral-200 transition-colors">
                    <div className="text-[13px] text-neutral-400 font-bold mb-1 uppercase tracking-tight">AI Visibility</div>
                    <div className="text-2xl font-black text-neutral-900 font-mono">84.2<span className="text-sm ml-0.5">%</span></div>
                  </div>
                  <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-100 group-hover:border-neutral-200 transition-colors">
                    <div className="text-[13px] text-neutral-400 font-bold mb-1 uppercase tracking-tight">Market Share</div>
                    <div className="text-2xl font-black text-green-600 font-mono">+12.5<span className="text-sm ml-0.5">%</span></div>
                  </div>
                </div>
              </div>
              
              {/* 背景装饰卡片 */}
              <div className="absolute -right-12 -top-12 w-40 h-52 bg-white/40 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 transform rotate-12 hidden lg:block -z-10"></div>
              <div className="absolute -left-16 -bottom-8 w-60 h-40 bg-neutral-900/5 backdrop-blur-sm rounded-2xl border border-neutral-200 transform -rotate-6 hidden lg:block -z-10"></div>
              
              {/* 扫光动画效果 */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out"></div>
            </div>
          </div>
        </section>

        <section id="trust" className="py-24">
          <div className="max-w-7xl mx-auto px-6 mb-12">
            <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-12">
              <div className="max-w-2xl">
                <h2 className="text-3xl md:text-5xl font-black mb-6 reveal-element">
                  赋能全球 300+ 行业领军企业优化 AI 曝光
                </h2>
                <p className="text-lg text-neutral-500 reveal-element delay-100">
                  我们只用真实数据说话，让您的品牌在生成式 AI 搜索结果中脱颖而出。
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
          </div>

          <div className="logo-wall">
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Card 01 - Visibility */}
            <div className="bento-card p-10 flex flex-col justify-between reveal-element delay-100 relative overflow-hidden group min-h-[600px]">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-green-50 rounded-full opacity-50 blur-3xl group-hover:bg-green-100 transition-colors"></div>
              <div className="relative z-10">
                <div className="w-12 h-12 mb-8 bg-white/40 backdrop-blur-md border border-white/20 rounded-xl flex items-center justify-center shadow-sm">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-neutral-900">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </div>
                <div className="font-mono text-[13px] text-neutral-400 mb-2 tracking-widest uppercase">01. Visibility</div>
                <h3 className="text-2xl font-bold mb-4 leading-tight">品牌可见度分析</h3>
                <p className="text-neutral-500 text-sm leading-relaxed mb-8">
                  在 ChatGPT、Perplexity 等主流 AI 模型中的曝光频次统计。
                </p>
                <div className="space-y-2">
                  <div className="text-5xl font-black text-neutral-900 font-mono tracking-tighter">84.2<span className="text-xl ml-1">%</span></div>
                  <div className="text-xs font-bold text-green-600 uppercase tracking-wide">核心提及率统计</div>
                </div>
              </div>
              <div className="relative z-10 pt-8 border-t border-neutral-100 mt-auto">
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-400 uppercase">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span>
                  推荐权重深度分析
                </div>
              </div>
            </div>

            {/* Card 02 - Competition */}
            <div className="bento-card p-10 flex flex-col justify-between reveal-element delay-200 relative overflow-hidden group min-h-[600px]">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-blue-50 rounded-full opacity-50 blur-3xl group-hover:bg-blue-100 transition-colors"></div>
              <div className="relative z-10">
                <div className="w-12 h-12 mb-8 bg-white/40 backdrop-blur-md border border-white/20 rounded-xl flex items-center justify-center shadow-sm">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-neutral-900">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </div>
                <div className="font-mono text-[13px] text-neutral-400 mb-2 tracking-widest uppercase">02. Competition</div>
                <h3 className="text-2xl font-bold mb-4 leading-tight">竞品对比与空位</h3>
                <p className="text-neutral-500 text-sm leading-relaxed mb-8">
                  寻找尚未被占领的语意空位，实现精准流量拦截。
                </p>
                <div className="space-y-2">
                  <div className="text-5xl font-black text-neutral-900 font-mono tracking-tighter">10<span className="text-xl ml-1">+</span></div>
                  <div className="text-xs font-bold text-blue-600 uppercase tracking-wide">识别竞品转化漏斗</div>
                </div>
              </div>
              <div className="relative z-10 pt-8 border-t border-neutral-100 mt-auto">
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-400 uppercase">
                  <span className="w-1.5 h-1.5 bg-blue-500 rounded-full"></span>
                  精准拦截蓝海词
                </div>
              </div>
            </div>

            {/* Card 03 - Action Plan */}
            <div className="bento-card p-10 flex flex-col justify-between reveal-element delay-300 relative overflow-hidden group min-h-[600px]">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-orange-50 rounded-full opacity-50 blur-3xl group-hover:bg-orange-100 transition-colors"></div>
              <div className="relative z-10">
                <div className="w-12 h-12 mb-8 bg-white/40 backdrop-blur-md border border-white/20 rounded-xl flex items-center justify-center shadow-sm">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-neutral-900">
                    <path d="m12 14 4-4" />
                    <path d="M3.34 19a10 10 0 1 1 17.32 0" />
                  </svg>
                </div>
                <div className="font-mono text-[13px] text-neutral-400 mb-2 tracking-widest uppercase">03. Action Plan</div>
                <h3 className="text-2xl font-bold mb-4 leading-tight">可执行优化建议</h3>
                <p className="text-neutral-500 text-sm leading-relaxed mb-8">
                  从内容重构到结构化数据注入，助你快速占领 AI 认知高地。
                </p>
                <div className="space-y-2">
                  <div className="text-5xl font-black text-neutral-900 font-mono tracking-tighter">3<span className="text-xl ml-1">步</span></div>
                  <div className="text-xs font-bold text-orange-600 uppercase tracking-wide">落地执行路径</div>
                </div>
              </div>
              <div className="relative z-10 pt-8 border-t border-neutral-100 mt-auto">
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-400 uppercase">
                  <span className="w-1.5 h-1.5 bg-orange-500 rounded-full"></span>
                  占领认知高地
                </div>
              </div>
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
