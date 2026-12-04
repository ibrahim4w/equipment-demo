import { useState, useEffect, useRef } from "react";
import { supabase } from "./lib/supabaseClient";
import Login from "./components/Login/Login";
import { LogoLockup } from "./components/common/Logo";
import OperationForm from "./components/Operations/OperationForm";
import OperationsList from "./components/Operations/OperationsList";
import MasterData from "./components/Master/MasterData";
import SupplierStatement from "./components/Statements/SupplierStatement";
import ClientStatement from "./components/Statements/ClientStatement";
import SupplyClientStatement from "./components/Statements/SupplyClientStatement";
import Dashboard from "./components/Dashboard/Dashboard";
import AuditLog from "./components/Audit/AuditLog";
import UserManagement from "./components/Users/UserManagement";
import SupplyForm from "./components/Supplies/SupplyForm";
import SupplyList from "./components/Supplies/SupplyList";
import SettingsScreen from "./components/Settings/SettingsScreen";
import BalanceAdjustmentsList from "./components/Statements/BalanceAdjustmentsList";
import SupplierBalances from "./components/Reports/SupplierBalances";
import BalanceCheck from "./components/Reports/BalanceCheck";
import ChartOfAccounts from './components/Accounting/ChartOfAccounts'
import JournalsScreen from './components/Accounting/JournalsScreen'
import JournalEntryForm from './components/Accounting/JournalEntryForm'
import GeneralLedger from './components/Accounting/GeneralLedger'
import TrialBalance from './components/Accounting/TrialBalance'
import FiscalPeriods from './components/Accounting/FiscalPeriods'
import FinancialStatements from './components/Accounting/FinancialStatements'
import BankReconciliation from './components/Accounting/BankReconciliation'
import OpeningBalances from './components/Accounting/OpeningBalances'
import { setPrintFallback } from "./utils/printName";
import WorkReport from "./components/Reports/WorkReport";
import SuppliesReport from "./components/Reports/SuppliesReport";
import EquipmentReport from "./components/Reports/EquipmentReport";
import ClientExtract from "./components/Statements/ClientExtract";
import GlobalSearch from "./components/Search/GlobalSearch";
import NotificationBell from "./components/Notifications/NotificationBell";
import { ToastProvider } from "./components/common/Toast";
import ThemeToggle from "./components/common/ThemeToggle";
import ErpShell from "./components/Shell/ErpShell";
import AppsHome, { pushRecent } from "./components/Shell/AppsHome";
import Welcome from "./components/Demo/Welcome";
import EntryPanel from "./components/Demo/EntryPanel";
import HelpBox from "./components/Demo/HelpBox";
import Guide from "./components/Demo/Guide";
import { AppsContext } from "./lib/appsContext";
import Treasury from "./components/Treasury/Treasury";
import FuelStock from "./components/Treasury/FuelStock";
import NotActivated from "./components/Treasury/NotActivated";
import MyRequests from "./components/Approvals/MyRequests";
import ApprovalsInbox from "./components/Approvals/ApprovalsInbox";
import { EVENT as APPROVALS_EVENT, S as APPROVAL_TEXT } from "./utils/approvalRequests";

import ErrorBoundary from "./components/common/ErrorBoundary";
import { clearSessionState } from "./utils/usePersistentState";

// ============================================================
// قايمة الصفحات (الـ sidebar) — مصدر واحد لكل حاجة: الاسم، مين يشوفها، وإيه اللي يتعرض.
// عشان تضيف وحدة جديدة (الخزنة، المخزن، ...) كفاية تضيف عنصر هنا في القسم المناسب
// (أو قسم جديد) من غير ما تلمس باقي الملف.
//   managerOnly: للمدير بس          hideForRoles: أدوار ماتشوفهاش
//   render(user, payload): بيرجّع الصفحة. payload = الفلتر اللي جاي من البحث السريع (لو فيه)
// ============================================================
const appsCtxRef = { current: { sections: [] } };
const NAV_SECTIONS = [
  {
    section: null,
    items: [{ key: "welcome", label: "الشرح", alwaysShow: true, navHidden: true, render: (_u, _p, nav) => <Welcome onNavigate={nav} /> }, { key: "apps", label: "التطبيقات", alwaysShow: true, navHidden: true, render: (user, _p, nav) => <AppsHome {...appsCtxRef.current} onNavigate={nav} user={user} /> }, { key: "dashboard", label: "الرئيسية", render: (user, _payload, nav) => <Dashboard currentUser={user} onNavigate={nav} /> }],
  },
  {
    section: "التسجيل",
    icon: "form",
    items: [
      { key: "form", label: "تسجيل عملية", render: (user, _p, nav) => <OperationForm currentUser={user} onNavigate={nav} /> },
      // تسجيل المياه صفحة لوحدها (اللي بيسجّلها شخص واحد): بتعرض عربيات المياه بس = العربيات اللي بتشتغل على وجهات.
      // «تسجيل عملية» العام (معدات وعربيات وسولار وسلف) مابيعرضش عربيات المياه عشان ما يحصلش لخبطة.
      { key: "waterForm", label: "تسجيل مياه", hideForRoles: ["fuel"], render: (user, _p, nav) => <OperationForm key="w-water" currentUser={user} workType="water" onNavigate={nav} /> },
      { key: "supplyForm", label: "تسجيل توريد", hideForRoles: ["fuel"], render: (user) => <SupplyForm currentUser={user} /> },
    ],
  },
  {
    section: "السجلات",
    icon: "list",
    items: [
      { key: "list", label: "سجل العمليات", render: (user, payload) => <OperationsList currentUser={user} initialFilters={payload} /> },
      { key: "supplyList", label: "سجل التوريدات", hideForRoles: ["fuel"], render: (user, payload) => <SupplyList currentUser={user} initialFilters={payload} /> },
      // طلبات الموافقة: بتظهر بعد ما يتشغّل sql/62 (requiresApprovals). «طلباتي» لغير المدير، و«طلبات الموافقة» للمدير.
      { key: "myRequests", label: APPROVAL_TEXT.myRequests, userOnly: true, alwaysShow: true, requiresApprovals: true, render: () => <MyRequests /> },
      { key: "approvals", label: APPROVAL_TEXT.approvals, managerOnly: true, alwaysShow: true, requiresApprovals: true, render: () => <ApprovalsInbox /> },
    ],
  },
  {
    section: "حسابات الموردين",
    icon: "statement",
    items: [
      { key: "statement", label: "كشف حساب مورد", render: (user, payload) => <SupplierStatement currentUser={user} initialSupplierId={payload?.supplierId} /> },
      { key: "adjustments", label: "تعديلات الأرصدة", managerOnly: true, render: () => <BalanceAdjustmentsList /> },
      { key: "balanceCheck", label: "اعتماد ومراجعة الأرصدة", managerOnly: true, render: () => <BalanceCheck /> },
    ],
  },
  {
    section: "حسابات العملاء",
    icon: "clientStatement",
    items: [
      { key: "clientStatement", label: "كشف حساب عميل", hideForRoles: ["fuel"], render: (user, payload) => <ClientStatement currentUser={user} initialClientId={payload?.clientId} /> },
      { key: "supplyClientStatement", label: "كشف حساب توريدات عميل", hideForRoles: ["fuel"], render: (user, payload) => <SupplyClientStatement currentUser={user} initialClientId={payload?.clientId} /> },
      { key: "clientExtract", label: "مستخلص عميل", hideForRoles: ["fuel"], render: (user, payload) => <ClientExtract currentUser={user} initialClientId={payload?.clientId} /> },
    ],
  },
  {
    // المحاسبة: إضافة فقط. الشاشات دي بتقرأ جداول المحاسبة الجديدة (sql/70) ومش بتلمس أي شاشة تشغيل.
    section: "المحاسبة",
    icon: "master",
    items: [
      { key: "chart", label: "دليل الحسابات", managerOnly: true, render: () => <ChartOfAccounts /> },
      { key: "openingBalances", label: "الأرصدة الافتتاحية", managerOnly: true, render: () => <OpeningBalances /> },
      { key: "journals", label: "القيود اليومية", managerOnly: true, render: (_u, _p, nav) => <JournalsScreen onNavigate={nav} /> },
      { key: "journalEntry", label: "قيد يومية", managerOnly: true, render: (_u, payload, nav) => <JournalEntryForm payload={payload} onNavigate={nav} /> },
      { key: "ledger", label: "دفتر الأستاذ", managerOnly: true, render: () => <GeneralLedger /> },
      { key: "trialBalance", label: "ميزان المراجعة", managerOnly: true, render: () => <TrialBalance /> },
      { key: "statements", label: "قائمة الدخل والمركز المالي", managerOnly: true, render: () => <FinancialStatements /> },
      { key: "bankRecon", label: "مطابقة الخزنة والبنك", managerOnly: true, render: () => <BankReconciliation /> },
      { key: "fiscalPeriods", label: "الفترات المالية", managerOnly: true, render: () => <FiscalPeriods /> },
    ],
  },
  {
    section: "التقارير",
    icon: "monthlyReport",
    items: [
      { key: "workReport", label: "ملخص الفترة", hideForRoles: ["fuel"], render: (user, payload) => <WorkReport currentUser={user} initialFilters={payload} /> },
      // تقرير التوريدات وتقرير المعدات: شاشتين لوحدهم (نفس الاستعلامات والحسابات، شكل بس). المفتاح suppliesReport فضل زي ما هو للروابط القديمة.
      { key: "suppliesReport", label: "تقرير التوريدات", hideForRoles: ["fuel"], render: (user) => <SuppliesReport currentUser={user} /> },
      { key: "equipmentReport", label: "تقرير المعدات", hideForRoles: ["fuel"], render: (user) => <EquipmentReport currentUser={user} /> },
      { key: "supplierBalances", label: "أرصدة الموردين", managerOnly: true, render: () => <SupplierBalances /> },
    ],
  },
  {
    // ظاهرة للمدير دايمًا؛ لحد ما يشغّل sql/60_treasury_and_fuel_stock.sql بتفتح شاشة «لسه ما اتفعّلتش» (moneyReady)
    section: "الخزنة والعُهد",
    icon: "master",
    items: [{ key: "treasury", label: "الخزنة والبنوك", managerOnly: true, render: (_u, _p, _n, ready) => ready ? <Treasury /> : <NotActivated title="الخزنة والبنوك" what="حسابات الخزنة والبنوك وأرصدتها" /> }],
  },
  {
    section: "المخزون",
    icon: "master",
    items: [{ key: "fuelStock", label: "مخزون السولار", managerOnly: true, render: (_u, _p, _n, ready) => ready ? <FuelStock /> : <NotActivated title="مخزون السولار" what="مخزون السولار" /> }],
  },
  {
    section: "البيانات الأساسية",
    icon: "master",
    items: [
      {
        key: "master",
        label: "الموردين والعملاء والمعدات",
        render: (user, payload) => <MasterData currentUser={user} initialPriceTargetId={payload?.priceEquipmentId} initialFocus={payload?.tab ? payload : undefined} />,
      },
    ],
  },
  {
    section: "دليل المحاسب",
    icon: "master",
    items: [{ key: "guide", label: "دليل المحاسب", alwaysShow: true, render: (user, _p, nav) => <Guide user={user} onNavigate={nav} /> }],
  },
  {
    section: "الإدارة",
    icon: "settings",
    items: [
      { key: "audit", label: "سجل التعديلات", managerOnly: true, render: () => <AuditLog /> },
      { key: "users", label: "إدارة المستخدمين", managerOnly: true, render: (user) => <UserManagement currentUser={user} pages={NAV_SECTIONS.flatMap((s) => s.items).map(({ key, label, hideForRoles, managerOnly }) => ({ key, label, hideForRoles, managerOnly, section: NAV_SECTIONS.find((sec) => sec.items.some((it) => it.key === key))?.section || null }))} /> },
      { key: "settings", label: "الإعدادات", managerOnly: true, render: (user, _p, nav) => <SettingsScreen onNavigate={nav} /> },
    ],
  },
];

// أيقونات القايمة الجانبية (بتظهر في الوضع الفاتح لما القايمة تتصغّر لشريط أيقونات). المفتاح = key الصفحة.
const NAV_ICONS = {
  dashboard: <path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />,
  form: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v10M7 12h10" /></>),
  waterForm: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  supplyForm: (<><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M12 11v10M3 7l9 4 9-4" /></>),
  list: <path d="M4 6h16M4 12h16M4 18h10" />,
  supplyList: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  statement: (<><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7" /></>),
  clientStatement: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>),
  supplyClientStatement: (<><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><circle cx="12" cy="12" r="2.5" /></>),
  clientExtract: (<><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></>),
  master: (<><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>),
  monthlyReport: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  supplierBalances: (<><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 15h2" /></>),
  balanceCheck: (<><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></>),
  suppliesReport: (<><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M8 12h8M8 16h5" /></>),
  equipmentReport: (<><rect x="3" y="9" width="12" height="7" rx="1.5" /><path d="M15 12h4l2 2v2h-6M6 19a1.5 1.5 0 1 0 0 .01M12 19a1.5 1.5 0 1 0 0 .01" /></>),
  workReport: (<><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 12h7M9 16h7" /></>),
  adjustments: (<><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>),
  audit: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  users: (<><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-3.5 3-5.5 7-5.5M17 11a3 3 0 1 0 0-6M22 20c0-3-2-4.7-5-5" /></>),
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></>),
  logout: <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />,
};

function NavIcon({ name }) {
  return (
    <svg className="nav-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {NAV_ICONS[name] || <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}

// المكان الحالي بيتحفظ في الرابط (#/كود-الصفحة): الريفريش يرجّعك لنفس الصفحة، وزر الرجوع في المتصفح يشتغل.
function viewFromHash() {
  const h = window.location.hash;
  return h.startsWith("#/") ? decodeURIComponent(h.slice(2)) || null : null;
}

function App() {
  const [session, setSession] = useState(null);
  const [view, setView] = useState(() => viewFromHash() || "apps");
  const firstNav = useRef(true);
  const [openGroups, setOpenGroups] = useState([]); // الأقسام المفتوحة في القايمة الجانبية (كل قسم بيتفتح ويتقفل لوحده)
  const sessionRef = useRef(null);
  const loggingOut = useRef(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const [navPayload, setNavPayload] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  // الخزنة ومخزون السولار: القوايم بتظهر بس لما المدير يشغّل ملف 60 (الجداول موجودة). قبل كده الصفحات مش ظاهرة ولا بتتحمّل.
  const [moneyReady, setMoneyReady] = useState(false);

  // التنقل من البحث السريع: بيوديك على الصفحة ومعاها الفلتر المطلوب
  // لما الصفحة تتغيّر (من القايمة أو من لينك جوه صفحة) القسم اللي فيها يتفتح لوحده
  useEffect(() => {
    const sec = NAV_SECTIONS.find((x) => x.section && x.items.some((i) => i.key === view));
    if (sec) setOpenGroups((g) => (g.includes(sec.section) ? g : [...g, sec.section]));
  }, [view]);

  // فحص واحد خفيف للمدير: لو جداول الخزنة والسولار مش موجودة (الملف 60 ما اتشغّلش) بنفضل «خامدين» من غير أي رسالة خطأ.
  useEffect(() => {
    if (session?.role !== "manager") { setMoneyReady(false); return undefined; }
    let cancelled = false;
    Promise.all([
      supabase.from("money_accounts").select("id").limit(1),
      supabase.from("fuel_tank_settings").select("id").limit(1),
    ]).then(([a, b]) => { if (!cancelled) setMoneyReady(!a.error && !b.error); }).catch(() => { if (!cancelled) setMoneyReady(false); });
    return () => { cancelled = true; };
  }, [session?.role, session?.id]);

  // طلبات الموافقة: جاهزة بس لو جدول operation_requests موجود (sql/62). قبل كده التبويبات مش بتظهر والتسجيل شغال زي الأول.
  const [approvals, setApprovals] = useState({ ready: false, badge: 0 });
  useEffect(() => {
    if (!session?.id) { setApprovals({ ready: false, badge: 0 }); return undefined; }
    let cancelled = false;
    const isMgr = session.role === "manager";
    const refresh = async () => {
      try {
        const { data, error } = await supabase.from("operation_requests").select("status, user_seen_at").in("status", ["pending", "approved", "rejected"]).limit(1000);
        if (cancelled) return;
        if (error) { setApprovals({ ready: false, badge: 0 }); return; }
        const rows = data || [];
        const badge = isMgr
          ? rows.filter((r) => r.status === "pending").length
          : rows.filter((r) => r.status === "pending" || !r.user_seen_at).length;
        setApprovals({ ready: true, badge });
      } catch { if (!cancelled) setApprovals({ ready: false, badge: 0 }); }
    };
    refresh();
    const t = setInterval(refresh, 60000);
    window.addEventListener(APPROVALS_EVENT, refresh);
    return () => { cancelled = true; clearInterval(t); window.removeEventListener(APPROVALS_EVENT, refresh); };
  }, [session?.id, session?.role]);

  function navigateTo(view, payload) {
    setView(view);
    setNavPayload(payload || null);
  }

  useEffect(() => {
    const target = "#/" + view;
    if (window.location.hash === target) {
      firstNav.current = false;
      return;
    }
    // أول مرة بنستبدل مدخل التاريخ (من غير ما نضيف مدخل زيادة)، وبعدها كل صفحة مدخل جديد
    if (firstNav.current) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
    firstNav.current = false;
  }, [view]);

  useEffect(() => {
    function onPop() {
      const v = viewFromHash();
      if (v) {
        setView(v);
        setNavPayload(null);
      }
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // لو جلسة الدخول انتهت أو اتلغت (تبويب تاني عمل خروج، انتهاء الصلاحية...) والشاشة لسه ظاهرة، الطلبات بتروح للقاعدة
  // كمستخدم مجهول وبترجع "permission denied". هنا بنرجّع شاشة الدخول فورًا برسالة واضحة بدل ما الشاشة تفضل شغالة بالغلط.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && sessionRef.current && !loggingOut.current) {
        clearSessionState();
        setSession(null);
        setView("dashboard");
        setSessionNotice("انتهت جلسة الدخول — سجّل الدخول من جديد.");
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function restoreSession() {
      const {
        data: { session: authSession },
      } = await supabase.auth.getSession();

      if (authSession) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, role, site_id, allowed_pages, is_owner")
          .eq("id", authSession.user.id)
          .single();

        if (profile) {
          setSession({ ...profile, id: authSession.user.id });
        }
      }

      setCheckingSession(false);
    }

    restoreSession();
  }, []);

  useEffect(() => {
    function blockNumberScroll(e) {
      if (e.target.type === "number") {
        e.target.blur();
      }
    }

    function blockNumberArrows(e) {
      if (
        e.target.type === "number" &&
        (e.key === "ArrowUp" || e.key === "ArrowDown")
      ) {
        e.preventDefault();
      }
    }

    document.addEventListener("wheel", blockNumberScroll, { passive: true });
    document.addEventListener("keydown", blockNumberArrows);

    return () => {
      document.removeEventListener("wheel", blockNumberScroll);
      document.removeEventListener("keydown", blockNumberArrows);
    };
  }, []);

  async function handleLogout() {
    loggingOut.current = true;
    await supabase.auth.signOut();
    loggingOut.current = false;
    clearSessionState();
    setSession(null);
    setSessionNotice("");
    setView("dashboard");
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[var(--text-dark)]">
        جارٍ التحميل...
      </div>
    );
  }

  if (!session) {
    return (
      <Login
        notice={sessionNotice}
        onLogin={(profile, userId) => {
          clearSessionState(); // أي اختيارات فاضلة من جلسة قبل كده (تبويب اتسترجع مثلًا) تتمسح — كل دخول بيبدأ نضيف
          setSessionNotice("");
          setSession({ ...profile, id: userId });
        }}
      />
    );
  }

  const roleLabel =
    session.role === "manager"
      ? "مدير النظام"
      : session.role === "operations"
      ? "مسؤول التشغيل"
      : "مسؤول السولار";

  // allowed_pages: لو المدير حدد صفحات للمستخدم ده، بيشوف دي بس (والرئيسية دايمًا) — حتى لو الصفحة مخفية عن دوره عادةً (hideForRoles).
  // لو ما حددش: بيشوف صفحات دوره الافتراضية. صفحات المدير (managerOnly) للمدير بس دايمًا (بياناتها محمية في القاعدة). تبسيط واجهة مش أمان.
  const allowedPages = Array.isArray(session.allowed_pages) && session.allowed_pages.length > 0 ? new Set(session.allowed_pages) : null;
  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter(
      (item) =>
        (!item.managerOnly || session.role === "manager") &&
        (!item.requiresMoney || moneyReady) &&
        (!item.requiresApprovals || approvals.ready) &&
        (!item.userOnly || session.role !== "manager") &&
        (allowedPages
          ? item.key === "dashboard" || item.alwaysShow || allowedPages.has(item.key)
          : !(item.hideForRoles && item.hideForRoles.includes(session.role)))
    ),
  })).filter((sec) => sec.items.length > 0);

  // الصفحة الحالية: لو المفتاح مش من الصفحات المسموحة للمستخدم ده (أو مش موجود) بنرجع للرئيسية.
  const allVisible = visibleSections.flatMap((sec) => sec.items);
  const currentItem = allVisible.find((item) => item.key === view) || allVisible[0];
  setPrintFallback(currentItem.label); // اسم ملف الطباعة/PDF الافتراضي = اسم الشاشة

  // الصفحة الحالية (نفس الشكل في العرضين). الرئيسية بتبدأ ببلاطات الوحدات (شكل الـ ERP) قبل اللوحة.
  const pageNode = (
    <div key={currentItem.key} className="page-enter">
      <ErrorBoundary label="الصفحة" resetKey={currentItem.key}>
        <HelpBox topic={currentItem.key} />
        {currentItem.render(session, navPayload, navigateTo, moneyReady)}
      </ErrorBoundary>
    </div>
  );

  appsCtxRef.current = { sections: visibleSections.map((s) => ({ ...s, items: s.items.filter((i) => !i.navHidden) })).filter((s) => s.items.length > 0) };
  if (currentItem.key !== "welcome") pushRecent(currentItem.key);

  // صفحة الشرح: بتعرض لوحدها من غير إطار النظام (زي شاشة الدخول) — الشريط الأسود تحت بيفضل ظاهر
  if (currentItem.key === "welcome") return <Welcome onNavigate={navigateTo} />

  // العرض الجديد (شكل ERP): إطار بس، والصفحات والحسابات جواه زي ما هي
  return (
      <ErpShell
        sections={visibleSections.map((s) => ({ ...s, items: s.items.filter((i) => !i.navHidden).map((i) => (i.requiresApprovals ? { ...i, badge: approvals.badge } : i)) })).filter((s) => s.items.length > 0)}
        currentItem={currentItem}
        onNavigate={navigateTo}
        user={session}
        roleLabel={roleLabel}
        onLogout={handleLogout}
        renderIcon={(name) => <NavIcon name={name} />}
        search={
          <GlobalSearch
            onSelectView={setView}
            onNavigate={navigateTo}
            currentUser={session}
            pages={allVisible.map(({ key, label }) => ({ key, label }))}
          />
        }
        quickItems={[
          ["form", "تسجيل عملية"],
          ["waterForm", "تسجيل مياه"],
          ["supplyForm", "تسجيل توريد"],
        ]
          .filter(([key]) => allVisible.some((i) => i.key === key))
          .map(([key, label]) => ({ key, label }))}
        bell={session.role === "manager" ? <NotificationBell currentUser={session} onNavigate={navigateTo} /> : null}
        theme={<ThemeToggle />}
      >
        {pageNode}
        {session.role === "manager" && <EntryPanel onOpen={(entry) => navigateTo("journalEntry", { id: entry.id, entryId: entry.id, entry })} />}
      </ErpShell>
    );
}

export default function AppWithToast() {
  return (
    <ToastProvider>
      <App />
    </ToastProvider>
  );
}