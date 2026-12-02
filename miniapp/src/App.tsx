import React, { useState, useEffect } from 'react';
import {
  Zap, Shield, Smartphone, Globe, Copy, Check, Clock, AlertTriangle, CheckCircle2, XCircle,
  CreditCard, ChevronRight, RefreshCw, Layers, User, Phone, Server, Send, ArrowRight, Eye,
  Lock, ArrowLeft, Download, Monitor, Sparkles, Filter, ExternalLink, HelpCircle, CheckCircle, Search, Home
} from 'lucide-react';

type TelegramUser = {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};

const API_BASE_URL = String(import.meta.env.VITE_API_URL ?? 'https://backend-nexboost.onrender.com').replace(/\/$/, '');
const PLAN_AMOUNTS = {
  weekly: 149.99,
  monthly: 349.99
} as const;

async function pingPaymentServer(timeoutMs = 10_000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function paymentErrorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'The payment server did not respond. Please check your connection and try again.';
  }
  if (error instanceof TypeError) {
    return 'Could not reach the payment server. Please check your connection and try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Your payment could not be saved. Please try again.';
}

async function compressImageToDataUrl(file: File, maxBytes = 800_000): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('The payment screenshot could not be read. Please select it again.'));
    reader.readAsDataURL(file);
  });

  if (rawDataUrl.length <= maxBytes) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let maxDimension = 1200;
      let quality = 0.78;
      let result = rawDataUrl;

      for (let attempt = 0; attempt < 5; attempt++) {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) break;

        // Fill white background so transparent PNGs convert cleanly to JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        result = canvas.toDataURL('image/jpeg', quality);
        if (result.length <= maxBytes) {
          resolve(result);
          return;
        }

        maxDimension = Math.round(maxDimension * 0.75);
        quality = Math.max(0.45, quality - 0.1);
      }

      if (result.length <= 4_000_000) {
        resolve(result);
      } else {
        reject(new Error('Screenshot is still too large after compression. Please crop the receipt and try again.'));
      }
    };
    img.onerror = () => {
      if (rawDataUrl.length <= 4_000_000) {
        resolve(rawDataUrl);
      } else {
        reject(new Error('Unsupported screenshot format or file too large. Please take a standard screenshot and try again.'));
      }
    };
    img.src = rawDataUrl;
  });
}


export default function App() {
  const [activeTab, setActiveTab] = useState('welcome');
  const [selectedNetwork, setSelectedNetwork] = useState('ethio');
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [selectedPlan, setSelectedPlan] = useState<'trial' | 'weekly' | 'monthly'>('monthly');
  const [copiedDns, setCopiedDns] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('telebirr');
  const [txnRef, setTxnRef] = useState('');
  const [setupOs, setSetupOs] = useState('android');
  const [telegramUser, setTelegramUser] = useState<TelegramUser | null>(null);
  const [telegramInitData, setTelegramInitData] = useState('');
  const [isTelegramContext, setIsTelegramContext] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [engagementAccepted, setEngagementAccepted] = useState(false);
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');
  const [screenshotError, setScreenshotError] = useState('');
  const [transactionError, setTransactionError] = useState('');
  const [paymentSubmission, setPaymentSubmission] = useState<{
    transactionId: string;
    method: string;
    submittedAt: string;
    screenshotName: string;
  } | null>(null);

  const [timeLeft, setTimeLeft] = useState({ hours: 23, minutes: 54, seconds: 18 });

  const goHome = () => {
    setEngagementAccepted(false);
    setActiveTab('welcome');
  };

  const goBack = () => {
    setEngagementAccepted(false);
    switch (activeTab) {
      case 'status':
        setActiveTab('payment');
        break;
      case 'payment':
      case 'free_trial':
        setActiveTab('plans');
        break;
      case 'network':
        setActiveTab('plans');
        break;
      case 'device':
        setActiveTab('network');
        break;
      case 'plans':
      case 'premium_dash':
      case 'expired':
      default:
        setActiveTab('welcome');
    }
  };

  useEffect(() => {
    void pingPaymentServer();

    const storedStatus = localStorage.getItem('nexboost-payment-status');
    if (storedStatus === 'pending' || storedStatus === 'approved' || storedStatus === 'rejected') {
      setPaymentStatus(storedStatus);
    }

    const storedSubmission = localStorage.getItem('nexboost-payment-submission');
    if (storedSubmission) {
      try {
        const parsed = JSON.parse(storedSubmission) as {
          transactionId: string;
          method: string;
          submittedAt: string;
          screenshotName: string;
        };
        setPaymentSubmission(parsed);
        setTxnRef(parsed.transactionId);
        setPaymentMethod(parsed.method);
      } catch {
        localStorage.removeItem('nexboost-payment-submission');
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('nexboost-payment-status', paymentStatus);
  }, [paymentStatus]);

  useEffect(() => {
    const telegramWindow = window as Window & {
      Telegram?: {
        WebApp?: {
          initData: string;
          ready: () => void;
          expand: () => void;
          initDataUnsafe?: {
            user?: TelegramUser;
          };
        };
      };
    };

    const webApp = telegramWindow.Telegram?.WebApp;
    if (!webApp) {
      return;
    }

    setIsTelegramContext(true);
    webApp.ready();
    webApp.expand();

    // Keep the signed authentication data in memory only.
    setTelegramInitData(webApp.initData ?? '');


    const user = webApp.initDataUnsafe?.user ?? null;
    if (user) {
      setTelegramUser(user);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { ...prev, hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedDns(true);
    setTimeout(() => setCopiedDns(false), 2000);
  };

  const telegramDisplayName = telegramUser?.first_name
    ? telegramUser.first_name
    : telegramUser?.username
      ? `@${telegramUser.username}`
      : 'Telegram user';

  return (
    <div className="min-h-screen bg-[#070a12] text-slate-100 font-sans antialiased selection:bg-emerald-500 selection:text-black">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="relative w-full max-w-[400px] h-[780px] bg-[#000000] rounded-[48px] p-3 shadow-2xl shadow-cyan-950/40 border-[4px] border-slate-800 ring-1 ring-slate-700/50 flex flex-col">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-black rounded-b-2xl z-50 flex items-center justify-center">
            <div className="w-12 h-1 bg-slate-800 rounded-full" />
            <div className="absolute right-6 w-2.5 h-2.5 bg-slate-900 rounded-full border border-slate-800" />
          </div>

          <div className="mt-5 px-4 py-2 bg-[#17212b] rounded-t-2xl flex items-center justify-between border-b border-slate-800/80 z-40">
            <button
              onClick={goBack}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1 text-[10px] font-bold text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="flex flex-col items-center">
              <span className="text-xs font-bold text-white tracking-wide">NEXBOOST Bot</span>
              <span className="text-[9px] text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> mini app
              </span>
            </div>
            <button
              onClick={goHome}
              className="flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-bold text-cyan-300"
            >
              <Home className="w-3.5 h-3.5" />
              Home
            </button>
          </div>

          <div className="flex-1 bg-[#0b0f19] text-slate-100 overflow-y-auto custom-scrollbar rounded-b-2xl relative flex flex-col">
            {renderScreen(activeTab, {
              selectedNetwork,
              setSelectedNetwork,
              selectedDevice,
              setSelectedDevice,
              selectedPlan,
              setSelectedPlan,
              copiedDns,
              copyToClipboard,
              paymentMethod,
              setPaymentMethod,
              txnRef,
              setTxnRef,
              setupOs,
              setSetupOs,
              timeLeft,
              setActiveTab,
              telegramUser,
              telegramInitData,
              isTelegramContext,
              telegramDisplayName,
              paymentStatus,
              setPaymentStatus,
              goBack,
              goHome,
              engagementAccepted,
              setEngagementAccepted,
              screenshotFile,
              setScreenshotFile,
              screenshotPreview,
              setScreenshotPreview,
              screenshotError,
              setScreenshotError,
              transactionError,
              setTransactionError,
              paymentSubmission,
              setPaymentSubmission,
            })}
          </div>

          <div className="w-full h-4 bg-black flex justify-center items-center rounded-b-[40px]">
            <div className="w-28 h-1 bg-slate-600 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function renderScreen(tabId: string, props: any) {
  switch (tabId) {
    case 'welcome':
      return <ScreenWelcome setActiveTab={props.setActiveTab} telegramUser={props.telegramUser} isTelegramContext={props.isTelegramContext} telegramDisplayName={props.telegramDisplayName} />;
    case 'plans':
      return <ScreenPlans setActiveTab={props.setActiveTab} selectedPlan={props.selectedPlan} setSelectedPlan={props.setSelectedPlan} />;
    case 'network':
      return <ScreenNetwork selectedNetwork={props.selectedNetwork} setSelectedNetwork={props.setSelectedNetwork} setActiveTab={props.setActiveTab} engagementAccepted={props.engagementAccepted} setEngagementAccepted={props.setEngagementAccepted} />;
    case 'device':
      return <ScreenDevice selectedDevice={props.selectedDevice} setSelectedDevice={props.setSelectedDevice} setActiveTab={props.setActiveTab} engagementAccepted={props.engagementAccepted} setEngagementAccepted={props.setEngagementAccepted} />;
    case 'free_trial':
      return <ScreenFreeTrial {...props} />;
    case 'payment':
      return (
        <ScreenPayment
          {...props}
          telegramUser={props.telegramUser}
          telegramInitData={props.telegramInitData}
          selectedPlan={props.selectedPlan}
        />
      );
    case 'status':
      return <ScreenPaymentStatus
        setActiveTab={props.setActiveTab}
        paymentStatus={props.paymentStatus}
        paymentMethod={props.paymentMethod}
        transactionId={props.txnRef}
        paymentSubmission={props.paymentSubmission}
        setPaymentStatus={props.setPaymentStatus}
        goBack={props.goBack}
        goHome={props.goHome}
      />;
    case 'premium_dash':
      return <ScreenPremiumDashboard {...props} />;
    case 'expired':
      return <ScreenExpired setActiveTab={props.setActiveTab} />;
    case 'admin':
      return <ScreenAdmin />;
    default:
      return <ScreenWelcome setActiveTab={props.setActiveTab} />;
  }
}

function ScreenWelcome({
  setActiveTab,
  telegramUser,
  isTelegramContext,
  telegramDisplayName,
}: {
  setActiveTab: (tab: string) => void;
  telegramUser?: { first_name?: string; username?: string } | null;
  isTelegramContext?: boolean;
  telegramDisplayName?: string;
}) {
  return (
    <div className="flex-1 p-5 flex flex-col justify-between bg-gradient-to-b from-[#0e1424] via-[#0b0f19] to-[#080b12]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/50 text-[10px] font-semibold text-slate-300">
          <Zap className="w-3 h-3 text-emerald-400" />
          <span>eFootball Ethiopia Dedicated</span>
        </div>
        <span className="text-[10px] font-mono text-slate-500">v2.4 Pro</span>
      </div>
      <div className="my-auto py-6 text-center flex flex-col items-center">
        <div className="relative mb-5">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-emerald-500 via-cyan-500 to-blue-600 p-0.5 shadow-xl shadow-emerald-500/20">
            <div className="w-full h-full bg-[#0b0f19] rounded-[14px] flex items-center justify-center">
              <Zap className="w-10 h-10 text-emerald-400 fill-emerald-400/20" />
            </div>
          </div>
          <div className="absolute -bottom-2 -right-2 bg-emerald-500 text-black font-extrabold text-[9px] px-2 py-0.5 rounded-full uppercase tracking-wider">
            DNS Pro
          </div>
        </div>

        <h1 className="text-2xl font-black text-white tracking-tight">NEXBOOST</h1>
        <p className="text-xs font-semibold text-cyan-400 tracking-widest uppercase mt-0.5">
          Play Better • Connect Faster • Win More
        </p>

        <p className="text-xs text-slate-400 mt-4 leading-relaxed max-w-[260px]">
          Dedicated personal DNS routing engineered specifically for Ethiopian mobile eFootball gamers.
        </p>

        <div className="mt-6 w-full bg-[#131b2e] border border-slate-800 p-3 rounded-xl flex items-center gap-3 text-left">
          <div className="w-9 h-9 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="flex-1 overflow-hidden">
            <div className="text-[10px] text-slate-400 font-medium">
              {isTelegramContext ? 'Telegram User Authenticated' : 'Demo mode (not launched from Telegram)'}
            </div>
            <div className="text-xs font-bold text-slate-200 truncate">
              {telegramUser?.username ? `@${telegramUser.username}` : telegramDisplayName || 'Guest player'}
            </div>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-6">
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <Shield className="w-4 h-4 text-emerald-400 mb-1" />
          <div className="text-[11px] font-bold text-slate-200">Unique Credentials</div>
          <div className="text-[9px] text-slate-400">Personal DNS address generated for your account</div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
          <Server className="w-4 h-4 text-cyan-400 mb-1" />
          <div className="text-[11px] font-bold text-slate-200">Ethio & Safaricom</div>
          <div className="text-[9px] text-slate-400">Optimized for Ethiopian mobile telco routes</div>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('plans')}
        className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 active:scale-[0.99] transition shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2"
      >
        <span>Get Started & Select Plan</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

function ScreenPlans({
  setActiveTab,
  selectedPlan,
  setSelectedPlan,
}: {
  setActiveTab: (tab: string) => void;
  selectedPlan: 'trial' | 'weekly' | 'monthly';
  setSelectedPlan: (plan: 'trial' | 'weekly' | 'monthly') => void;
}) {

  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">Select Your Plan</h2>
            <p className="text-[11px] text-slate-400">Choose a DNS subscription tier</p>
          </div>
          <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full border border-slate-700">Step 1 of 3</span>
        </div>

        <div className="space-y-3">
          <div
            onClick={() => setSelectedPlan('trial')}
            className={`p-4 rounded-2xl border transition cursor-pointer relative ${selectedPlan === 'trial'
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Single Use Only
                </span>
                <h3 className="text-sm font-bold text-white mt-1">24-Hour Free Trial</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">Instant activation. Experience personal DNS routing.</p>
              </div>
              <div className="text-right">
                <span className="text-base font-black text-white">0.00</span>
                <span className="text-[10px] text-slate-400 block">ETB / 24 hrs</span>
              </div>
            </div>
          </div>

          <div
            onClick={() => setSelectedPlan('weekly')}
            className={`p-4 rounded-2xl border transition cursor-pointer relative ${selectedPlan === 'weekly'
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-sm font-bold text-white">Weekly Access</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">7 Days full personal DNS routing</p>
              </div>
              <div className="text-right">
                <span className="text-base font-black text-white">149.99</span>
                <span className="text-[10px] text-slate-400 block">ETB / Week</span>
              </div>
            </div>
          </div>

          <div
            onClick={() => setSelectedPlan('monthly')}
            className={`p-4 rounded-2xl border transition cursor-pointer relative overflow-hidden ${selectedPlan === 'monthly'
                ? 'bg-gradient-to-b from-[#111c2e] to-[#0d1424] border-cyan-400 ring-1 ring-cyan-400/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="absolute top-0 right-0 bg-gradient-to-l from-cyan-400 to-emerald-400 text-slate-950 font-black text-[9px] px-3 py-0.5 rounded-bl-lg uppercase tracking-wider">
              Best Value
            </div>

            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  Monthly VIP Pro <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">30 Days uninterrupted performance</p>
              </div>
              <div className="text-right">
                <span className="text-base font-black text-cyan-400">349.99</span>
                <span className="text-[10px] text-slate-400 block">ETB / Month</span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
                <Check className="w-3 h-3 text-cyan-400" /> Unique Personal DNS Hostname
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
                <Check className="w-3 h-3 text-cyan-400" /> Priority Admin Payment Approval
              </div>
            </div>
          </div>
        </div>
      </div>

      <button
        onClick={() => {
          if (selectedPlan === 'trial') setActiveTab('free_trial');
          else setActiveTab('network');
        }}
        className="mt-4 w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 transition flex items-center justify-center gap-2"
      >
        <span>{selectedPlan === 'trial' ? 'Activate Free Trial' : 'Continue to Network Setup'}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

function ScreenNetwork({ selectedNetwork, setSelectedNetwork, setActiveTab }: { selectedNetwork: string; setSelectedNetwork: (v: string) => void; setActiveTab: (tab: string) => void }) {
  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">Select Telco Network</h2>
            <p className="text-[11px] text-slate-400">Personal DNS target routing configuration</p>
          </div>
          <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full border border-slate-700">Step 2 of 3</span>
        </div>

        <div className="space-y-3">
          <div
            onClick={() => setSelectedNetwork('ethio')}
            className={`p-4 rounded-2xl border transition cursor-pointer flex items-center gap-4 ${selectedNetwork === 'ethio'
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Globe className="w-6 h-6 text-emerald-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Ethio Telecom</h3>
                {selectedNetwork === 'ethio' && <CheckCircle className="w-4 h-4 text-emerald-400" />}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">Optimized for Ethio Telecom 4G/LTE mobile networks</p>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[9px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded">Ethio Route Ready</span>
              </div>
            </div>
          </div>

          <div
            onClick={() => setSelectedNetwork('safaricom')}
            className={`p-4 rounded-2xl border transition cursor-pointer flex items-center gap-4 ${selectedNetwork === 'safaricom'
                ? 'bg-slate-900 border-cyan-400 ring-1 ring-cyan-400/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Globe className="w-6 h-6 text-cyan-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Safaricom Ethiopia</h3>
                {selectedNetwork === 'safaricom' && <CheckCircle className="w-4 h-4 text-cyan-400" />}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">Configured for Safaricom 4G data routing</p>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[9px] bg-cyan-950 text-cyan-400 border border-cyan-800 px-2 py-0.5 rounded">Safaricom Route Ready</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 p-3 rounded-xl bg-slate-900/40 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
          <HelpCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>Each network selection assigns an isolated DNS node tailored to your provider's mobile data gateways.</span>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('device')}
        className="mt-4 w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 transition flex items-center justify-center gap-2"
      >
        <span>Select Device</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

function ScreenDevice({ selectedDevice, setSelectedDevice, setActiveTab }: { selectedDevice: string; setSelectedDevice: (v: string) => void; setActiveTab: (tab: string) => void }) {
  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">Select Smartphone OS</h2>
            <p className="text-[11px] text-slate-400">Formated setup instructions for your OS</p>
          </div>
          <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full border border-slate-700">Step 3 of 3</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div
            onClick={() => setSelectedDevice('android')}
            className={`p-4 rounded-2xl border transition cursor-pointer flex flex-col items-center text-center ${selectedDevice === 'android'
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-2">
              <Smartphone className="w-6 h-6 text-emerald-400" />
            </div>
            <h3 className="text-sm font-bold text-white">Android Device</h3>
            <span className="text-[10px] text-slate-400 mt-1">Private DNS Settings (DoH / DoT)</span>
          </div>

          <div
            onClick={() => setSelectedDevice('iphone')}
            className={`p-4 rounded-2xl border transition cursor-pointer flex flex-col items-center text-center ${selectedDevice === 'iphone'
                ? 'bg-slate-900 border-cyan-400 ring-1 ring-cyan-400/50'
                : 'bg-[#0f1422]/60 border-slate-800/80 hover:border-slate-700'
              }`}
          >
            <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-2">
              <Smartphone className="w-6 h-6 text-cyan-400" />
            </div>
            <h3 className="text-sm font-bold text-white">iPhone (iOS)</h3>
            <span className="text-[10px] text-slate-400 mt-1">iOS Mobile Profile Config</span>
          </div>
        </div>

        <div className="mt-5 p-3.5 rounded-xl bg-[#121929] border border-slate-800">
          <div className="text-xs font-bold text-slate-200 mb-1">Configuration Summary</div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 py-1 border-b border-slate-800">
            <span>Selected Network:</span>
            <span className="text-emerald-400 font-semibold">Ethio Telecom</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 py-1">
            <span>Device OS:</span>
            <span className="text-cyan-400 font-semibold uppercase">{selectedDevice}</span>
          </div>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('payment')}
        className="mt-4 w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 transition flex items-center justify-center gap-2"
      >
        <span>Proceed to Payment</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

function ScreenFreeTrial({ copiedDns, copyToClipboard, setupOs, setSetupOs, timeLeft, setActiveTab }: any) {
  const trialDns = 'ethio-trial-892.nexboost.net';

  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div className="space-y-4">
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/60 to-slate-900 border border-emerald-500/40 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
            <div>
              <div className="text-xs font-bold text-emerald-400">Free Trial Active</div>
              <div className="text-[10px] text-slate-400">Single-use 24-hour evaluation</div>
            </div>
          </div>
          <div className="flex items-center gap-1 bg-black/40 px-2.5 py-1 rounded-lg border border-slate-800 text-xs font-mono font-bold text-slate-200">
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {String(timeLeft.hours).padStart(2, '0')}:{String(timeLeft.minutes).padStart(2, '0')}:{String(timeLeft.seconds).padStart(2, '0')}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f1524] border border-slate-800">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-1">Your Unique Personal DNS Link</span>
          <div className="flex items-center gap-2 bg-[#070a12] p-2.5 rounded-xl border border-slate-800">
            <span className="text-xs font-mono text-emerald-400 font-bold truncate flex-1">{trialDns}</span>
            <button
              onClick={() => copyToClipboard(trialDns)}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 text-[11px] font-bold transition flex items-center gap-1 shrink-0"
            >
              {copiedDns ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedDns ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-300">Setup Guide</span>
            <div className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5">
              <button
                onClick={() => setSetupOs('android')}
                className={`px-2.5 py-1 rounded text-[10px] font-bold ${setupOs === 'android' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                  }`}
              >
                Android
              </button>
              <button
                onClick={() => setSetupOs('iphone')}
                className={`px-2.5 py-1 rounded text-[10px] font-bold ${setupOs === 'iphone' ? 'bg-cyan-400 text-slate-950' : 'text-slate-400'
                  }`}
              >
                iPhone
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 text-[11px] space-y-2">
            {setupOs === 'android' ? (
              <>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-emerald-400 font-bold">1.</span>
                  <span>Open Android <strong>Settings</strong> &gt; <strong>Network &amp; Internet</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-emerald-400 font-bold">2.</span>
                  <span>Select <strong>Private DNS</strong> &gt; Choose <strong>Private DNS provider hostname</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-emerald-400 font-bold">3.</span>
                  <span>Paste <code className="text-emerald-400 bg-black/50 px-1 rounded">{trialDns}</code> and save.</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">1.</span>
                  <span>Open <strong>Settings</strong> &gt; <strong>Wi-Fi</strong> or <strong>Cellular Data Options</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">2.</span>
                  <span>Tap <strong>Configure DNS</strong> &gt; Select <strong>Manual</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">3.</span>
                  <span>Add Server: <code className="text-cyan-400 bg-black/50 px-1 rounded">{trialDns}</code>.</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('plans')}
        className="mt-4 w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
      >
        <span>Upgrade to Paid Subscription</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function ScreenPayment({
  paymentMethod,
  setPaymentMethod,
  txnRef,
  setTxnRef,
  setActiveTab,
  setPaymentStatus,
  setPaymentSubmission,
  screenshotFile,
  setScreenshotFile,
  screenshotPreview,
  setScreenshotPreview,
  screenshotError,
  setScreenshotError,
  transactionError,
  setTransactionError,
  telegramUser,
  telegramInitData,
  selectedPlan,
}: any) {
  const checkoutAmount = PLAN_AMOUNTS[selectedPlan === 'weekly' ? 'weekly' : 'monthly'];
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedPaymentNumber, setCopiedPaymentNumber] = useState(false);
  const activePaymentNumber = paymentMethod === 'telebirr' ? '0907554351' : '1000516714259';

  const handleCopyPaymentNumber = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(activePaymentNumber);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = activePaymentNumber;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedPaymentNumber(true);
      window.setTimeout(() => setCopiedPaymentNumber(false), 2000);
    } catch {
      setCopiedPaymentNumber(false);
    }
  };

  const handleScreenshotChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setScreenshotFile(null);
      setScreenshotPreview('');
      setScreenshotError('A payment screenshot is required.');
      return;
    }

    if (file.type && !file.type.startsWith('image/')) {
      setScreenshotFile(null);
      setScreenshotPreview('');
      setScreenshotError('Please upload an image screenshot.');
      return;
    }

    setScreenshotFile(file);
    setScreenshotPreview(URL.createObjectURL(file));
    setScreenshotError('');
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    let valid = true;

    if (!txnRef.trim()) {
      setTransactionError('Transaction ID / Reference Number is required.');
      valid = false;
    } else {
      setTransactionError('');
    }

    if (!screenshotFile) {
      setScreenshotError('A payment screenshot is required.');
      valid = false;
    }

    if (!selectedDevice || !['android', 'iphone'].includes(selectedDevice)) {
      setTransactionError('Please select Android or iPhone before submitting your payment.');
      valid = false;
    }

    if (!valid) return;

    const initData = typeof telegramInitData === 'string' ? telegramInitData : '';
    if (!initData) {
      setTransactionError('Open NEXBOOST from the Telegram bot before submitting your payment.');
      return;
    }

    const storedTelegramId = Number(localStorage.getItem('nexboost-telegram-id') ?? '0');
    const telegramId = telegramUser?.id ?? storedTelegramId;
    if (!Number.isInteger(telegramId) || telegramId <= 0) {
      setTransactionError('Open NEXBOOST from the Telegram bot before submitting your payment.');
      return;
    }

    const submission = {
      transactionId: txnRef.trim(),
      method: paymentMethod,
      submittedAt: new Date().toISOString(),
      screenshotName: screenshotFile?.name ?? 'payment-proof.png',
    };

    let proofUri: string | null = null;
    try {
      proofUri = await compressImageToDataUrl(screenshotFile);
    } catch (error) {
      setScreenshotError(error instanceof Error ? error.message : 'The payment screenshot could not be read.');
      return;
    }
    const plan = selectedPlan === 'weekly' ? 'weekly' : 'monthly';
    const paymentPayload = {
      telegramId: telegramId || 0,
      username: telegramUser?.username ?? null,
      firstName: telegramUser?.first_name ?? null,
      lastName: telegramUser?.last_name ?? null,
      plan,
      amount: checkoutAmount,
      paymentMethod,
      transactionRef: txnRef.trim(),
      paymentProof: proofUri,
      network: selectedNetwork,
      device: selectedDevice
    };

    setIsSubmitting(true);
    setTransactionError('');
    const requestId = window.crypto.randomUUID();

    const submitOnce = async (timeoutMs: number) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();
      try {
        const response = await fetch(`${API_BASE_URL}/api/payments/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `tma ${initData}`,
            'X-Request-Id': requestId
          },
          body: JSON.stringify(paymentPayload),
          signal: controller.signal
        });

        const payload = await response.json().catch(() => ({} as { ok?: boolean; error?: string }));
        console.info('payment_submit_response', {
          requestId,
          status: response.status,
          ok: response.ok,
          durationMs: Date.now() - startedAt,
          endpoint: `${API_BASE_URL}/api/payments/submit`
        });
        if (!response.ok || payload?.ok === false) {
          const serverError = typeof payload?.error === 'string' ? payload.error : 'Unable to send payment to the dashboard database.';
          const error = new Error(response.status === 503 ? 'The payment server is starting. Please try again in a moment.' : serverError);
          (error as Error & { retryable?: boolean }).retryable = response.status === 503 || response.status >= 500;
          throw error;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          (error as DOMException & { retryable?: boolean }).retryable = true;
        }
        if (error instanceof TypeError) {
          (error as TypeError & { retryable?: boolean }).retryable = true;
        }
        throw error;
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      await pingPaymentServer(12_000);
      try {
        await submitOnce(25_000);
      } catch (error) {
        const retryable = Boolean((error as { retryable?: boolean })?.retryable);
        if (!retryable) {
          throw error;
        }
        console.info('payment_submit_retry', { requestId, endpoint: `${API_BASE_URL}/api/payments/submit` });
        await pingPaymentServer(12_000);
        await submitOnce(25_000);
      }
    } catch (error) {
      console.error('Payment submission failed:', {
        requestId,
        name: error instanceof Error ? error.name : 'unknown'
      });
      setTransactionError(paymentErrorMessage(error));
      return;
    } finally {
      setIsSubmitting(false);
    }

    setPaymentSubmission(submission);
    localStorage.setItem('nexboost-payment-submission', JSON.stringify(submission));
    localStorage.setItem('nexboost-telegram-id', String(telegramUser?.id ?? localStorage.getItem('nexboost-telegram-id') ?? 0));
    setPaymentStatus('pending');
    localStorage.setItem('nexboost-payment-status', 'pending');
    setActiveTab('status');
  };

  const paymentInstructions = paymentMethod === 'telebirr'
    ? 'Open your Telebirr app and find your successful payment receipt. Copy the exact Transaction ID and enter it below. Upload a clear screenshot showing the transaction ID, amount, date, and successful payment status.'
    : 'Open your CBE mobile banking app and find your successful transfer receipt. Copy the exact Transaction Reference Number and enter it below. Upload a clear screenshot showing the reference number, amount, date, and successful payment status.';

  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-white">Payment Checkout</h2>
          <span className="text-[11px] font-bold text-cyan-400">{checkoutAmount.toFixed(2)} ETB</span>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            onClick={() => setPaymentMethod('telebirr')}
            className={`p-3 rounded-xl border text-left transition ${paymentMethod === 'telebirr'
                ? 'bg-slate-900 border-emerald-500 ring-1 ring-emerald-500/40'
                : 'bg-[#0f1422]/60 border-slate-800'
              }`}
          >
            <div className="text-xs font-bold text-white">Telebirr</div>
            <div className="text-[9px] text-slate-400">Direct Phone Transfer</div>
          </button>
          <button
            onClick={() => setPaymentMethod('cbe')}
            className={`p-3 rounded-xl border text-left transition ${paymentMethod === 'cbe'
                ? 'bg-slate-900 border-cyan-400 ring-1 ring-cyan-400/40'
                : 'bg-[#0f1422]/60 border-slate-800'
              }`}
          >
            <div className="text-xs font-bold text-white">CBE</div>
            <div className="text-[9px] text-slate-400">Commercial Bank</div>
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-[#0e1424] border border-slate-800 space-y-3 mb-4">
          {paymentMethod === 'telebirr' ? (
            <>
              <div className="flex justify-between items-center text-xs gap-2">
                <span className="text-slate-400">Telebirr Phone Number:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-emerald-400">0907554351</span>
                  <button
                    type="button"
                    onClick={handleCopyPaymentNumber}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    {copiedPaymentNumber ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedPaymentNumber ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-400">Receiver:</span>
                <span className="font-bold text-slate-200">Roman</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between items-center text-xs gap-2">
                <span className="text-slate-400">CBE Account:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-cyan-400">1000516714259</span>
                  <button
                    type="button"
                    onClick={handleCopyPaymentNumber}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/20 transition"
                  >
                    {copiedPaymentNumber ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedPaymentNumber ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-400">Account Name:</span>
                <span className="font-bold text-slate-200">Kirubel Alemayehu</span>
              </div>
            </>
          )}
          <div className="flex justify-between items-center text-xs pt-2 border-t border-slate-800/80">
            <span className="text-slate-400">Total Amount:</span>
            <span className="font-bold text-white">{checkoutAmount.toFixed(2)} ETB</span>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-300 leading-relaxed mb-4">
          {paymentInstructions}
        </div>

        <div className="mb-4 rounded-2xl border border-slate-800 bg-[#0b1020] p-3">
          <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">
            Example receipt layout
          </div>
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/80 p-3 space-y-2">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>{paymentMethod === 'telebirr' ? 'Transaction ID' : 'Reference Number'}</span>
              <span className="font-mono text-emerald-400">ABC123456</span>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Amount</span>
              <span className="text-slate-200">349.99 ETB</span>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Date</span>
              <span className="text-slate-200">2026-11-10</span>
            </div>
            <div className="text-[10px] text-emerald-400 font-bold">Successful payment status</div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-300 block">
            {paymentMethod === 'telebirr' ? 'Transaction ID' : 'Transaction Reference Number'}
          </label>
          <input
            type="text"
            placeholder={paymentMethod === 'telebirr' ? 'e.g. TXN987654321' : 'e.g. FT24098X71'}
            value={txnRef}
            onChange={(e) => {
              setTxnRef(e.target.value);
              if (e.target.value.trim()) setTransactionError('');
            }}
            className="w-full bg-[#070a12] border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
          />
          {transactionError ? <p className="text-[10px] text-red-400">{transactionError}</p> : null}
        </div>

        <div className="mt-4 space-y-2">
          <label className="text-xs font-bold text-slate-300 block">Payment Screenshot</label>
          <input
            type="file"
            accept="image/*"
            onChange={handleScreenshotChange}
            className="block w-full text-[11px] text-slate-300 file:mr-3 file:rounded-xl file:border-0 file:bg-emerald-500/15 file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-400"
          />
          {screenshotError ? <p className="text-[10px] text-red-400">{screenshotError}</p> : null}

          {screenshotPreview ? (
            <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">Screenshot preview</div>
              <div className="relative overflow-hidden rounded-xl border border-slate-700">
                <img src={screenshotPreview} alt="Payment proof preview" className="h-40 w-full object-cover" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setScreenshotFile(null);
                  setScreenshotPreview('');
                  setScreenshotError('A payment screenshot is required.');
                }}
                className="mt-2 text-[10px] font-bold text-cyan-400 underline"
              >
                Replace screenshot
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <button
        onClick={handleSubmit}
        disabled={isSubmitting}
        className="mt-4 w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60 transition flex items-center justify-center gap-2"
      >
        <span>{isSubmitting ? 'Submitting Payment…' : 'Submit Payment'}</span>
        <ArrowRight className="w-4 h-4" />
      </button>

      <div className="mt-3 p-3.5 rounded-2xl bg-[#0b1020] border border-slate-800/90 space-y-2">
        <div className="text-[10px] uppercase tracking-wider font-bold text-cyan-400">
          What You Will Submit
        </div>
        <ul className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
          <li className="flex items-start gap-2">
            <span className="text-emerald-400 font-bold">1.</span>
            <span>
              Your selected plan (<strong className="text-white">{selectedPlan === 'weekly' ? 'Weekly' : 'Monthly'}</strong> — {checkoutAmount.toFixed(2)} ETB) and payment method (<strong className="text-white">{paymentMethod === 'telebirr' ? 'Telebirr' : 'CBE'}</strong>).
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-emerald-400 font-bold">2.</span>
            <span>
              Your {paymentMethod === 'telebirr' ? 'Transaction ID' : 'Transaction Reference Number'} and payment receipt screenshot for verification.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-emerald-400 font-bold">3.</span>
            <span>
              Once submitted, our team reviews your payment and activates your VIP subscription in the Status tab.
            </span>
          </li>
        </ul>
      </div>
    </div>
  );
}

function ScreenPaymentStatus({
  paymentStatus,
  paymentMethod,
  transactionId,
  paymentSubmission,
  setActiveTab,
}: {
  paymentStatus: 'pending' | 'approved' | 'rejected';
  paymentMethod: string;
  transactionId: string;
  paymentSubmission?: { submittedAt?: string; transactionId?: string; method?: string } | null;
  setActiveTab: (tab: string) => void;
}) {
  const displayMethod = paymentMethod === 'telebirr' ? 'Telebirr' : 'CBE';
  const displayTransactionId = transactionId || paymentSubmission?.transactionId || 'Not available';
  const submittedAt = paymentSubmission?.submittedAt ? new Date(paymentSubmission.submittedAt).toLocaleString() : 'Pending';

  if (paymentStatus === 'approved') {
    return (
      <div className="flex-1 p-5 flex flex-col justify-between">
        <div className="p-5 rounded-2xl bg-[#0f1524] border border-emerald-500/30 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Payment Approved</h3>
          <p className="text-[11px] text-slate-400 mt-1 max-w-[240px]">Your subscription has been confirmed by the administrator.</p>
          <button
            onClick={() => setActiveTab('premium_dash')}
            className="mt-4 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 transition"
          >
            Open DNS Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (paymentStatus === 'rejected') {
    return (
      <div className="flex-1 p-5 flex flex-col justify-between">
        <div className="p-5 rounded-2xl bg-[#0f1524] border border-red-500/30 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mb-3">
            <XCircle className="w-6 h-6 text-red-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Payment Rejected</h3>
          <p className="text-[11px] text-slate-400 mt-1 max-w-[240px]">Your payment was reviewed and rejected by the administrator. Please check the rejection reason and resubmit.</p>
          <button
            onClick={() => setActiveTab('payment')}
            className="mt-4 px-4 py-2 rounded-xl bg-slate-800 text-slate-200 font-bold text-xs hover:bg-slate-700 transition"
          >
            Update Payment
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div className="p-5 rounded-2xl bg-[#0f1524] border border-amber-500/30 flex flex-col items-center text-center">
        <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-3">
          <Clock className="w-6 h-6 text-amber-400 animate-spin" />
        </div>
        <h3 className="text-sm font-bold text-white">Pending Verification</h3>
        <p className="text-[11px] text-slate-400 mt-2 max-w-[240px]">
          Your payment has been submitted successfully. Our administrator will review your transaction and confirm your subscription shortly. Please wait for confirmation.
        </p>

        <div className="mt-4 w-full rounded-xl bg-slate-900/80 border border-slate-800 p-3 text-left space-y-2 text-[10px] text-slate-300">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Status:</span>
            <span className="font-bold text-amber-400">Pending</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Transaction ID:</span>
            <span className="font-mono text-slate-200 break-all">{displayTransactionId}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Payment method:</span>
            <span className="text-slate-200">{displayMethod}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Submitted:</span>
            <span className="text-slate-200">{submittedAt}</span>
          </div>
        </div>
      </div>

      <div className="text-center mt-4">
        <a href="#support" className="text-[11px] text-cyan-400 hover:underline">Need Help? Contact NEXBOOST Telegram Support</a>
      </div>
    </div>
  );
}

function ScreenPremiumDashboard({ copiedDns, copyToClipboard, setupOs, setSetupOs, setActiveTab }: any) {
  const proDns = 'ethio-pro-892.nexboost.net';

  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div className="space-y-4">
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-cyan-950/80 via-slate-900 to-emerald-950/40 border border-cyan-500/40 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <div>
              <div className="text-xs font-bold text-cyan-400 flex items-center gap-1">
                <span>VIP Monthly Active</span> <Sparkles className="w-3 h-3" />
              </div>
              <div className="text-[10px] text-slate-400">Expires: Dec 6, 2026 (29 Days left)</div>
            </div>
          </div>
          <span className="text-[9px] font-bold bg-cyan-500/20 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/30">PRO ROUTE</span>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f1524] border border-slate-800">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-1">Personal Dedicated DNS Address</span>
          <div className="flex items-center gap-2 bg-[#070a12] p-2.5 rounded-xl border border-slate-800">
            <span className="text-xs font-mono text-cyan-400 font-bold truncate flex-1">{proDns}</span>
            <button
              onClick={() => copyToClipboard(proDns)}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-400 border border-cyan-500/40 text-[11px] font-bold transition flex items-center gap-1 shrink-0"
            >
              {copiedDns ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedDns ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-300">Device Configuration</span>
            <div className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5">
              <button
                onClick={() => setSetupOs('android')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${setupOs === 'android' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                  }`}
              >
                Android
              </button>
              <button
                onClick={() => setSetupOs('iphone')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${setupOs === 'iphone' ? 'bg-cyan-400 text-slate-950' : 'text-slate-400'
                  }`}
              >
                iPhone
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800/80 text-[11px] space-y-2">
            {setupOs === 'android' ? (
              <>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">1.</span>
                  <span>Open Android <strong>Settings</strong> &gt; <strong>Network &amp; Internet</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">2.</span>
                  <span>Select <strong>Private DNS</strong> &gt; Choose <strong>Private DNS provider hostname</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">3.</span>
                  <span>Paste <code className="text-cyan-400 bg-black/50 px-1 rounded">{proDns}</code> and save.</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">1.</span>
                  <span>Open <strong>Settings</strong> &gt; <strong>Wi-Fi</strong> or <strong>Cellular Data Options</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">2.</span>
                  <span>Tap <strong>Configure DNS</strong> &gt; Select <strong>Manual</strong>.</span>
                </div>
                <div className="flex gap-2 text-slate-300">
                  <span className="font-mono text-cyan-400 font-bold">3.</span>
                  <span>Add Server: <code className="text-cyan-400 bg-black/50 px-1 rounded">{proDns}</code>.</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('expired')}
        className="mt-4 w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800 text-[11px] font-semibold transition"
      >
        Simulate Subscription Expiry
      </button>
    </div>
  );
}

function ScreenExpired({ setActiveTab }: { setActiveTab: (tab: string) => void }) {
  return (
    <div className="flex-1 p-5 flex flex-col justify-between">
      <div>
        <div className="p-4 rounded-2xl bg-gradient-to-r from-red-950/60 to-slate-900 border border-red-500/40 text-center flex flex-col items-center mb-4">
          <div className="w-10 h-10 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mb-2">
            <AlertTriangle className="w-5 h-5 text-red-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Subscription Expired</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">Your personal DNS credentials have been temporarily suspended.</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#0f1524] border border-slate-800 opacity-60 mb-4">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-2">Individual DNS Access</span>
          <div className="text-xs font-mono text-slate-500 line-through">ethio-pro-892.nexboost.net</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0e1424] border border-slate-800 text-xs space-y-2">
          <div className="font-bold text-slate-200">Quick Renewal Options:</div>
          <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80 text-[11px]">
            <span className="text-slate-300">Monthly VIP Pro (Recommended)</span>
            <span className="font-bold text-cyan-400">349.99 ETB</span>
          </div>
          <div className="flex justify-between items-center py-1.5 text-[11px]">
            <span className="text-slate-300">Weekly Access</span>
            <span className="font-bold text-slate-300">149.99 ETB</span>
          </div>
        </div>
      </div>

      <button
        onClick={() => setActiveTab('plans')}
        className="mt-4 w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs uppercase tracking-wider hover:opacity-95 transition flex items-center justify-center gap-2"
      >
        <RefreshCw className="w-4 h-4" />
        <span>Renew Subscription Now</span>
      </button>
    </div>
  );
}

function ScreenAdmin() {
  const [adminTab, setAdminTab] = useState('pending');
  const [users, setUsers] = useState([
    { id: '1', name: 'Abebe_eFM', plan: 'Monthly VIP', method: 'Telebirr', ref: 'FT24098X71', status: 'pending', date: 'Just now' },
    { id: '2', name: 'Dawit_PES', plan: 'Weekly', method: 'CBE Bank', ref: 'CBE981240', status: 'pending', date: '5m ago' },
    { id: '3', name: 'Kebede_eF', plan: 'Monthly VIP', method: 'Telebirr', ref: 'FT11029A88', status: 'approved', date: '2h ago' },
    { id: '4', name: 'Yared_Gamer', plan: 'Weekly', method: 'Telebirr', ref: 'FT99201Z00', status: 'rejected', date: '1d ago' },
  ]);

  const updateStatus = (id: string, newStatus: string) => {
    setUsers(users.map(u => (u.id === id ? { ...u, status: newStatus } : u)));
  };

  const filteredUsers = users.filter(u => adminTab === 'all' || u.status === adminTab);

  return (
    <div className="flex-1 p-4 md:p-5 flex flex-col justify-between w-full max-w-full">
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-cyan-400" /> Administrative Panel
            </h2>
            <p className="text-[11px] text-slate-400">Manage user payments and personal DNS provisioning</p>
          </div>
          <span className="text-[10px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 px-2.5 py-1 rounded-full font-mono">Admin Verified</span>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[10px] text-slate-400">All Users</div>
            <div className="text-sm font-bold text-white mt-0.5">{users.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-amber-500/30">
            <div className="text-[10px] text-amber-400">Pending</div>
            <div className="text-sm font-bold text-amber-400 mt-0.5">{users.filter(u => u.status === 'pending').length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-emerald-500/30">
            <div className="text-[10px] text-emerald-400">Approved</div>
            <div className="text-sm font-bold text-emerald-400 mt-0.5">{users.filter(u => u.status === 'approved').length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900 border border-red-500/30">
            <div className="text-[10px] text-red-400">Rejected</div>
            <div className="text-sm font-bold text-red-400 mt-0.5">{users.filter(u => u.status === 'rejected').length}</div>
          </div>
        </div>

        <div className="flex bg-[#0f1422] p-1 rounded-xl border border-slate-800 text-[11px] font-bold">
          {['pending', 'approved', 'rejected', 'all'].map(tab => (
            <button
              key={tab}
              onClick={() => setAdminTab(tab)}
              className={`flex-1 py-1.5 rounded-lg capitalize transition ${adminTab === tab ? 'bg-slate-800 text-white border border-slate-700' : 'text-slate-400'
                }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
          {filteredUsers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No records found for this view filter.</div>
          ) : (
            filteredUsers.map(user => (
              <div key={user.id} className="p-3 rounded-xl bg-[#0e1424] border border-slate-800 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200">@{user.name}</span>
                  <span className="text-[10px] text-slate-500">{user.date}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{user.plan} • {user.method}</span>
                  <code className="bg-black/50 px-1.5 py-0.5 rounded text-cyan-400 font-mono text-[10px]">{user.ref}</code>
                </div>

                {user.status === 'pending' && (
                  <div className="flex gap-2 mt-1 pt-2 border-t border-slate-800/80">
                    <button
                      onClick={() => updateStatus(user.id, 'approved')}
                      className="flex-1 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40 rounded text-[10px] font-bold transition"
                    >
                      Approve & Provision DNS
                    </button>
                    <button
                      onClick={() => updateStatus(user.id, 'rejected')}
                      className="px-3 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40 rounded text-[10px] font-bold transition"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
