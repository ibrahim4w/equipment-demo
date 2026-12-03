import { supabase } from "../lib/supabaseClient";
import { fetchAll } from "./fetchAll";
import { localDate } from "./dates";

export const fmtNum = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

// ============================================================
// الأرصدة — بتقرأ من الـ View: supplier_balances
// الرصيد الحالي = رصيد سابق + صافي العمليات النشطة + التعديلات
// (الدفعة/السلفة بتتحسب ضمن net_amount كعملية مستقلة)
// ============================================================

export async function getSupplierBalances() {
  const { data, error } = await supabase
    .from("supplier_balances")
    .select("*")
    .order("current_balance", { ascending: true });
  if (error) throw error;
  return data || [];
}

// ============================================================
// التعديلات (فروق الأسعار + الاحتياطي اليدوي)
// ============================================================

export async function getAdjustments({ partyType, partyId, from, to } = {}) {
  // fetchAll: كان فيه limit(300) بيقطع القايمة من غير تنبيه، ومراجعة المورد بتجمع مبالغ التعديلات
  // من القايمة دي — فلو اتقطعت كان الإجمالي يطلع غلط. الترتيب بالـ id كمان عشان الصفحات ماتتداخلش.
  const rows = await fetchAll(() => {
    let q = supabase
      .from("balance_adjustments")
      .select(
        `
      *,
      suppliers ( name ),
      equipment ( type, code )
      `
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (partyType) q = q.eq("party_type", partyType);
    if (partyType === "supplier" && partyId) q = q.eq("supplier_id", partyId);
    if (from) q = q.gte("created_at", `${from}T00:00:00`);
    if (to) q = q.lte("created_at", `${to}T23:59:59`);
    return q;
  });
  return rows;
}

export async function addManualAdjustment(payload) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("balance_adjustments")
    .insert({ ...payload, adjustment_type: "manual", created_by: user?.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAdjustment(id) {
  const { error } = await supabase.from("balance_adjustments").delete().eq("id", id);
  if (error) throw error;
}

// ============================================================
// النسخة الاحتياطية — بتجمع كل جداول النظام في ملف واحد
// ============================================================

export async function runBackup() {
  // كل جداول النظام (بما فيها سجل التعديلات والمرفقات ومستخلصات العملاء)
  const tables = [
    "suppliers",
    "clients",
    "equipment",
    "supply_items",
    "operations",
    "supplies",
    "settings",
    "settings_history",
    "balance_adjustments",
    "equipment_rates",
    "equipment_route_rates",
    "haul_routes",
    "operations_audit",
    "operation_attachments",
    "supply_attachments",
    "profiles",
    "sites",
    "client_item_prices",
    "client_opening_quantities",
    "client_prices",
    "client_extract_openings",
    "client_opening_money",
    "tax_rates",
  ];

  // ترتيب ثابت للصفحات (settings معندهاش id)
  const orderColumn = { settings: "key" };

  const dump = {
    app: "نظام إدارة المقاولات المتكامل — شركة النموذج للمقاولات",
    generated_at: new Date().toISOString(),
    tables: {},
  };

  for (const t of tables) {
    try {
      // Supabase بترجّع 1000 صف بس في الاستعلام الواحد — fetchAll بيجيب الكل على دفعات
      dump.tables[t] = await fetchAll(() =>
        supabase.from(t).select("*").order(orderColumn[t] || "id", { ascending: true })
      );
    } catch (err) {
      // جدول من غير عمود id: نجرّب من غير ترتيب (الجداول دي صغيرة)
      try {
        dump.tables[t] = await fetchAll(() => supabase.from(t).select("*"));
      } catch {
        throw new Error(`فشل تصدير جدول ${t}: ${err.message || err}`);
      }
    }
  }

  // عدد الصفوف في كل جدول — عشان تتأكد إن مفيش حاجة ناقصة
  dump.row_counts = Object.fromEntries(Object.entries(dump.tables).map(([k, v]) => [k, v.length]));

  return dump;
}

export function downloadBackupFile(dump) {
  const blob = new Blob([JSON.stringify(dump, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-equipment-${localDate()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}