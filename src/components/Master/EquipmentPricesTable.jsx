import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../common/Toast";
import { fmtNum } from "../../utils/balances";
import { parseRate } from "../../utils/rates";
import { localDate, fmtDate } from "../../utils/dates";
import { resetBasisInfo } from "../../utils/equipmentBases";

/**
 * جدول أسعار المعدة (جوه فورم تعديل المعدة، للمدير):
 *  - أول سطر = السعر الأساسي للمعدة (كل المواقع) — بيتعدّل من خانة السعر اللي في الفورم نفسه أو من «تغيير سعر».
 *  - باقي السطور = أسعار إضافية: سعر مختلف لموقع معين، أو طريقة حساب تانية للمعدة
 *    (باليومية لمعدة بالمتر، أو بالمتر لمعدة باليومية).
 *  - وقت تسجيل العملية السيستم بيختار السعر لوحده حسب موقع المستخدم اللي بيسجّل: سعر موقعه الأول،
 *    وبعدين «كل المواقع»، وبعدين السعر الأساسي. أحدث تاريخ سريان لحد تاريخ العملية هو اللي بيتاخد.
 *  - العمليات القديمة مابتتغيّرش. السطور بتتحفظ فورًا (مش مرتبطة بزرار حفظ الفورم).
 */
// «باليومية» عندنا = حساب بعدد الساعات (والسعر لكل ساعة)، و«بالمتر» = نقلات × تكعيب
const BASIS_LABEL = { hour: "باليومية", day: "باليومية", meter: "بالمتر" };
const BASIS_UNIT = { hour: "ج/ساعة", day: "ج/ساعة", meter: "ج/م³" };

export default function EquipmentPricesTable({ equipment }) {
  const showToast = useToast();
  const isMeter = equipment.pricing_type === "per_meter";
  const primaryBasis = isMeter ? "meter" : "hour";
  const basisOptions = isMeter ? ["meter", "day"] : ["hour", "meter"];
  const generalRate = Number(isMeter ? equipment.meter_rate : equipment.hourly_rate) || 0;

  const [lines, setLines] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [basis, setBasis] = useState(basisOptions[1]);
  const [price, setPrice] = useState("");
  const [from, setFrom] = useState(localDate());

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipment.id]);

  async function load() {
    setLoading(true);
    const [linesRes, sitesRes] = await Promise.all([
      supabase
        .from("equipment_price_lines")
        .select("id, site_id, basis, price, effective_from, sites ( name )")
        .eq("equipment_id", equipment.id)
        .order("basis")
        .order("site_id", { nullsFirst: true })
        .order("effective_from", { ascending: false }),
      supabase.from("sites").select("id, name").eq("status", "نشط").order("id"),
    ]);
    if (linesRes.error) showToast("تعذّر تحميل الأسعار: " + linesRes.error.message, "error");
    setLines(linesRes.data || []);
    setSites(sitesRes.data || []);
    setLoading(false);
  }

  // السعر العام (كل المواقع) لطريقة الحساب الأساسية هو السطر الأول فوق، فهنا لازم موقع
  const siteRequired = basis === primaryBasis;

  async function addLine() {
    const value = parseRate(price);
    if (siteRequired && !siteId) {
      showToast("اختار الموقع — السعر العام للمعدة هو السعر الأساسي فوق", "error");
      return;
    }
    if (!(value > 0)) {
      showToast("اكتب السعر (أكبر من صفر)", "error");
      return;
    }
    if (!from) {
      showToast("اختار تاريخ بداية السعر", "error");
      return;
    }
    setAdding(true);
    try {
      const { error } = await supabase.from("equipment_price_lines").insert({
        equipment_id: equipment.id,
        site_id: siteId ? Number(siteId) : null,
        basis,
        price: value,
        effective_from: from,
      });
      if (error) {
        if (error.code === "23505") throw new Error("فيه سعر بنفس الموقع وطريقة الحساب والتاريخ ده");
        throw error;
      }
      showToast("تم إضافة السعر", "success");
      resetBasisInfo();
      setPrice("");
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setAdding(false);
    }
  }

  async function removeLine(line) {
    const where = line.sites?.name ? `موقع ${line.sites.name}` : "كل المواقع";
    if (!confirm(`مسح سعر ${BASIS_LABEL[line.basis]} (${where}) من ${fmtDate(line.effective_from)}؟ العمليات القديمة مش هتتغيّر.`)) return;
    setBusyId(line.id);
    try {
      const { error } = await supabase.from("equipment_price_lines").delete().eq("id", line.id);
      if (error) throw error;
      showToast("تم مسح السعر", "success");
      resetBasisInfo();
      await load();
    } catch (e) {
      showToast("حدث خطأ: " + (e.message || e), "error");
    } finally {
      setBusyId(null);
    }
  }

  const inputCls =
    "w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]";
  const cell = "px-3 py-2.5 text-[var(--text-dark)]";

  return (
    <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
      <p className="text-sm font-bold text-[var(--text-dark)]">أسعار المعدة</p>
      <p className="text-xs text-[var(--muted)] leading-relaxed">
        السطر الأول هو السعر الأساسي (بيتعدّل من خانة السعر فوق أو من «تغيير سعر»). ضيف تحته سعر مختلف لموقع معين، أو طريقة حساب تانية (
        {isMeter ? "باليومية" : "بالمتر"}). وقت التسجيل السيستم بيختار السعر حسب موقع المستخدم اللي بيسجّل: سعر موقعه الأول، وبعدين «كل المواقع»،
        وبعدين السعر الأساسي (مدير النظام بياخد بموقع العميل). الأسعار دي للعمليات الجديدة بس، والقديمة مابتتغيّرش. السعر الخاص للمورد ليه الأولوية.
      </p>

      <div className="rounded-md border border-[var(--border)] overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-[var(--muted)] text-xs bg-[var(--bg-light)]">
              <th className="text-right px-3 py-2 font-semibold">الموقع</th>
              <th className="text-right px-3 py-2 font-semibold">الحساب</th>
              <th className="text-right px-3 py-2 font-semibold">السعر</th>
              <th className="text-right px-3 py-2 font-semibold">من تاريخ</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-[var(--border)] bg-[var(--bg-light)]/60">
              <td className={`${cell} font-medium`}>كل المواقع</td>
              <td className={cell}>{BASIS_LABEL[primaryBasis]}</td>
              <td className={`${cell} whitespace-nowrap`}>
                {generalRate > 0 ? (
                  <>
                    {fmtNum(generalRate)} <span className="text-xs text-[var(--muted)]">{BASIS_UNIT[primaryBasis]}</span>
                  </>
                ) : (
                  <span className="text-[var(--muted)]">مش محدد</span>
                )}
              </td>
              <td className={`${cell} text-xs text-[var(--muted)]`}>السعر الأساسي</td>
              <td></td>
            </tr>
            {loading && (
              <tr className="border-t border-[var(--border)]">
                <td colSpan={5} className="px-3 py-3 text-center text-xs text-[var(--muted)]">
                  جارٍ التحميل...
                </td>
              </tr>
            )}
            {!loading &&
              lines.map((l) => (
                <tr key={l.id} className="border-t border-[var(--border)]">
                  <td className={`${cell} font-medium`}>{l.sites?.name || "كل المواقع"}</td>
                  <td className={cell}>{BASIS_LABEL[l.basis]}</td>
                  <td className={`${cell} whitespace-nowrap`}>
                    {fmtNum(Number(l.price))} <span className="text-xs text-[var(--muted)]">{BASIS_UNIT[l.basis]}</span>
                  </td>
                  <td className={`${cell} whitespace-nowrap`}>{fmtDate(l.effective_from)}</td>
                  <td className="px-3 py-2.5 text-left">
                    <button
                      type="button"
                      onClick={() => removeLine(l)}
                      disabled={busyId === l.id}
                      className="text-xs text-red-600 hover:underline font-semibold disabled:opacity-40"
                    >
                      مسح
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">طريقة الحساب</label>
          <select value={basis} onChange={(e) => setBasis(e.target.value)} className={inputCls}>
            {basisOptions.map((b) => (
              <option key={b} value={b}>
                {BASIS_LABEL[b]}
                {b === primaryBasis ? " (الأساسي — لموقع معين)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">الموقع</label>
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className={inputCls}>
            <option value="" disabled={siteRequired}>
              {siteRequired ? "اختر الموقع" : "كل المواقع"}
            </option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">السعر ({BASIS_UNIT[basis]})</label>
          <input
            type="text"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={inputCls}
            placeholder={basis === "meter" ? "سعر المتر" : "سعر الساعة"}
          />
        </div>
        <div>
          <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1">من تاريخ</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </div>
      </div>
      <button
        type="button"
        onClick={addLine}
        disabled={adding}
        className="w-full text-sm px-4 py-2.5 rounded-md bg-[var(--primary)] text-white font-semibold disabled:opacity-50"
      >
        {adding ? "جارٍ الإضافة..." : "إضافة سعر"}
      </button>
    </div>
  );
}
