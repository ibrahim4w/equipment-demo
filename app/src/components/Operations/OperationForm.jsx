import LiveEntry from '../Demo/LiveEntry'
import MasahaSummary from '../Shell/MasahaSummary'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { handleSessionExpired } from '../../utils/authErrors'
import MasahaIcon from '../Shell/MasahaIcon'
import SearchableSelect from '../common/SearchableSelect'
import NumberField from '../common/NumberField'
import CurrencyField from '../common/CurrencyField'
import { useToast } from '../common/Toast'
import { localDate, fmtDate } from '../../utils/dates'
import AnimatedFormBackground from '../common/AnimatedFormBackground'
import { scopeClientsQuery } from '../../utils/siteScope'
import ApprovalDialog from '../Approvals/ApprovalDialog'
import { S as AP, blockedReason, reasonText as apReasonText, notifyChanged as apNotify } from '../../utils/approvalRequests'

const ALL_TYPES = [
  { value: 'تشغيل', label: 'تشغيل' },
  { value: 'سولار', label: 'سولار' },
  { value: 'سلفة', label: 'دفعة' },
]

// بنخزن آخر تاريخ في sessionStorage عشان يفضل زي ما هو طول الجلسة (تسجيل يوم كامل في الغالب بيبقى لنفس التاريخ)،
// وبيتمسح لما يقفل التبويب/المتصفح أو يعمل تسجيل خروج.
const LAST_DATE_KEY = 'eq_last_operation_date'

// كل فورم له ذاكرته لوحده (المورد والعميل والمعدة بتفضل زي ما اخترتها لحد ما تغيّرها)، ومفيش فورم بيشوف ذاكرة التاني:
//   run     = تشغيل (الصفحة العامة)   → المورد + العميل + المعدة
//   fuel    = سولار                   → المورد + معدة السولار (اختيارية) — حقل منفصل تمامًا عن معدة التشغيل
//   advance = دفعة                    → مفيش (بتتفضّى خالص بعد كل دفعة، والتاريخ بس هو اللي بيفضل)
//   water   = صفحة تسجيل المياه        → المورد + العميل + عربية المياه
// عشان كده معدة التشغيل عمرها ما تتسجّل على عملية سولار، ولا معدة السولار على عملية تشغيل.
// الذاكرة دي بتعيش طول ما انت فاتح صفحة التسجيل بس (بين عملية والتانية): لما تطلع لصفحة تانية أو تعمل خروج أو
// ترفريش بتتصفّر، وزرار «تفريغ الحقول» بيصفّرها في أي وقت. (التاريخ هو الوحيد اللي بيفضل طول الجلسة.)
const MEMORY_FIELDS = {
  run: ['supplierId', 'clientId', 'equipmentId', 'calcBasis'],
  water: ['supplierId', 'clientId', 'equipmentId'],
  fuel: ['supplierId', 'fuelEquipmentId'],
  advance: [],
}

function formIdFor(workType, operationType) {
  if (workType === 'water') return 'water'
  if (operationType === 'سولار') return 'fuel'
  if (operationType === 'سلفة') return 'advance'
  return 'run'
}

function keyFor(base, userId) {
  return `${base}_${userId || 'anon'}`
}

function getStoredDate(userId) {
  try {
    return sessionStorage.getItem(keyFor(LAST_DATE_KEY, userId)) || localDate()
  } catch {
    return localDate()
  }
}

// workType='water': صفحة «تسجيل مياه» — تشغيل بس، وبتعرض عربيات المياه بس (العربيات اللي تصنيفها «مياه»).
// من غيره (تسجيل عملية العام) كل حاجة زي ما كانت، ما عدا عربيات المياه (ليها صفحتها).
// عربية المياه: الوجهة اختيارية (بتتحدد لها وجهة افتراضية، كدهشور، وتقدر تغيّرها في كل عملية)،
// والسعر سعر العربية نفسها (أو سعر خاص لها على وجهة معينة لو اتحدد).
const TYPE_ICONS = { 'تشغيل': 'truck', 'سولار': 'drop', 'سلفة': 'wallet' }
const TYPE_HINTS = { 'تشغيل': 'ساعات أو نقلات', 'سولار': 'لترات على المعدة', 'سلفة': 'لمورد أو من عميل' }

const WORK_TYPES = {
  water: { title: 'تسجيل مياه', hint: 'عربيات المياه' },
}
const isWaterCar = (e) => e.category === 'مياه'

export default function OperationForm({ currentUser, workType = '', onNavigate }) {
  const isManager = currentUser.role === 'manager'
  const showToast = useToast()

  const TYPES = workType
    ? ALL_TYPES.filter((t) => t.value === 'تشغيل')
    : currentUser.role === 'manager'
    ? ALL_TYPES
    : currentUser.role === 'operations'
    ? ALL_TYPES.filter((t) => t.value === 'تشغيل')
    : ALL_TYPES.filter((t) => t.value === 'سولار')

  const [operationType, setOperationType] = useState(TYPES[0]?.value || 'تشغيل')
  // القيم اللي فاكرها الفورم ده (بتتحدّث لما تختار، وبتتحمّل تاني لما ترجع لنفس الفورم)
  const formId = formIdFor(workType, operationType)
  const memoryRef = useRef({}) // ذاكرة الفورمات (جوه الصفحة بس — بتتصفّر لما الصفحة تتقفل)
  const remember = (patch) => {
    const clean = {}
    Object.keys(patch).forEach((k) => {
      if ((MEMORY_FIELDS[formId] || []).includes(k)) clean[k] = patch[k]
    })
    memoryRef.current[formId] = { ...(memoryRef.current[formId] || {}), ...clean }
  }
  const [supplierId, setSupplierId] = useState('')
  const [date, setDate] = useState(getStoredDate(currentUser.id))
  const [clientId, setClientId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  // طريقة الحساب (للمعدة اللي ليها حسابين فقط، زي باليومية وبالمتر): فاضي = الطريقة الأساسية للمعدة
  const [calcBasis, setCalcBasis] = useState('')
  // أنواع الحساب الإضافية لكل معدة (من «أسعار حسب الموقع» في شاشة المعدات): { رقم_المعدة: ['day'|'meter'|'hour', ...] }
  const [extraBases, setExtraBases] = useState({})
  // معدة السولار (اختيارية): حقل منفصل تمامًا عن معدة التشغيل وليه ذاكرته لوحده (فورم السولار)
  const [fuelEquipmentId, setFuelEquipmentId] = useState('')
  const [hours, setHours] = useState('')
  const [tripCount, setTripCount] = useState('')
  const [cubicCapacityUsed, setCubicCapacityUsed] = useState('')
  const [fuelLiters, setFuelLiters] = useState('')
  const [advanceAmount, setAdvanceAmount] = useState('')
  // مصدر الدفعة (خزنة/بنك): اختياري وللمدير بس، ويظهر بس لو الخزنة اتفعّلت وفيه حسابات. من غير اختيار الدفعة بتتسجل زي ما هي بالظبط.
  const [moneyAccounts, setMoneyAccounts] = useState([])
  const [moneyAccountId, setMoneyAccountId] = useState('')
  const [notes, setNotes] = useState('')
  const [attachmentFile, setAttachmentFile] = useState(null)

  const [suppliers, setSuppliers] = useState([])
  const [clients, setClients] = useState([])
  const [equipment, setEquipment] = useState([])
  const [fuelPrice, setFuelPrice] = useState(0)
  const [meterPrice, setMeterPrice] = useState(0)

  const [loading, setLoading] = useState(false)

  // بعد الحفظ: بنعرض حالة "تم الحفظ" ونديك خيار ترفق الملف
  const [savedOperationId, setSavedOperationId] = useState(null)
  // ملخص اللي اتسجّل فعلًا (بيظهر في شاشة «تم الحفظ») عشان أي اختيار غلط يتلاحظ فورًا
  const [savedSummary, setSavedSummary] = useState(null)
  const [duplicateWarning, setDuplicateWarning] = useState(null)
  // سعر المعدة مع المورد المختار (من القاعدة): هل ليها سعر؟ وهل ليه سعر خاص؟ (الرقم بيوصل للمدير بس)
  const [priceInfo, setPriceInfo] = useState(null)
  // تحذير لو التاريخ أقدم من 30 يوم (غالبًا غلطة سنة أو يوم): { payload, days }
  const [dateWarning, setDateWarning] = useState(null)
  const [approvalDialog, setApprovalDialog] = useState(null) // رسالة «العملية بانتظار موافقة المدير» بعد حفظ طلب
  const [checkingDuplicate, setCheckingDuplicate] = useState(false)
  const [uploadingAttachment, setUploadingAttachment] = useState(false)

  async function loadReferenceData() {
    const { data: sup } = await supabase.from('suppliers').select('id, name, code, tax_exempt').eq('status', 'نشط')
    setSuppliers((sup || []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})`, tax_exempt: s.tax_exempt })))

    let cliQuery = supabase.from('clients').select('id, name, code').eq('status', 'نشط')
    cliQuery = scopeClientsQuery(cliQuery, currentUser)
    const { data: cli } = await cliQuery
    setClients((cli || []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })))

    const { data: eq } = await supabase
      .from('equipment')
      .select('id, type, code, hourly_rate, meter_rate, pricing_type, category, default_cubic_capacity')
      .eq('status', 'نشط')
    setEquipment(
      (eq || []).map((e) => ({
        value: e.id,
        label: `${e.type} (${e.code})`,
        rate: e.hourly_rate,
        meterRate: e.meter_rate,
        pricingType: e.pricing_type,
        category: e.category || '',
        defaultCubic: e.default_cubic_capacity != null ? Number(e.default_cubic_capacity) : null,
      }))
    )

    const { data: basesRows } = await supabase.rpc('equipment_extra_bases')
    const basesMap = {}
    ;(basesRows || []).forEach((b) => {
      if (!basesMap[b.equipment_id]) basesMap[b.equipment_id] = []
      basesMap[b.equipment_id].push(b.basis)
    })
    setExtraBases(basesMap)

    const { data: settingsRows } = await supabase
      .from('settings')
      .select('key, value')
      .in('key', ['fuel_price', 'meter_price'])

    const fuel = settingsRows?.find((s) => s.key === 'fuel_price')
    const meter = settingsRows?.find((s) => s.key === 'meter_price')
    if (fuel) setFuelPrice(parseFloat(fuel.value))
    if (meter) setMeterPrice(parseFloat(meter.value))
  }

  useEffect(() => {
    loadReferenceData()
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(keyFor(LAST_DATE_KEY, currentUser.id), date)
    } catch {
      // sessionStorage ممكن يكون مش متاح (خاص/متصفح قديم) - نكمل عادي من غير ما نوقف التطبيق
    }
  }, [date])

  // لما تغيّر نوع العملية (تشغيل / سولار / دفعة): كل فورم بيرجّع اختياراته هو، مش بتاعة الفورم اللي كنت فيه
  useEffect(() => {
    const m = memoryRef.current[formId] || {}
    setSupplierId(m.supplierId ?? '')
    setClientId(m.clientId ?? '')
    setEquipmentId(m.equipmentId ?? '')
    setCalcBasis(m.calcBasis ?? '')
    setFuelEquipmentId(m.fuelEquipmentId ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId])

  // أمان: أي اختيار محفوظ مش موجود في القايمة دلوقتي (مورد/عميل/معدة اتمسحوا أو اتعطّلوا) بيتفضّى —
  // عشان مايتسجّلش حاجة مش ظاهرة قدامك في الحقل
  useEffect(() => {
    if (suppliers.length > 0 && supplierId && !suppliers.some((x) => String(x.value) === String(supplierId))) {
      setSupplierId('')
      remember({ supplierId: '' })
    }
    if (clients.length > 0 && clientId && !clients.some((x) => String(x.value) === String(clientId))) {
      setClientId('')
      remember({ clientId: '' })
    }
    if (equipment.length > 0 && fuelEquipmentId && !equipment.some((x) => String(x.value) === String(fuelEquipmentId))) {
      setFuelEquipmentId('')
      remember({ fuelEquipmentId: '' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suppliers, clients, equipment])

  // صفحة المياه: عربيات المياه بس. الصفحة العامة: كل المعدات والعربيات ما عدا عربيات المياه.
  const visibleEquipment = workType === 'water' ? equipment.filter(isWaterCar) : equipment.filter((e) => !isWaterCar(e))

  // لو معدة محفوظة من آخر مرة مش من القايمة دي (مثلًا عربية مياه في الصفحة العامة)، نفضّي الاختيار عشان ما تتسجلش بالغلط
  useEffect(() => {
    if (equipmentId && equipment.length > 0 && !visibleEquipment.some((e) => String(e.value) === String(equipmentId))) {
      setEquipmentId('')
      remember({ equipmentId: '' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipment, workType])

  const selectedEquipment = visibleEquipment.find((e) => e.value === equipmentId)

  // السعر الخاص بالمورد على المعدة (لو اتحدد من «أسعار الموردين» في شاشة المعدات): بيتجاب كل ما المورد أو المعدة يتغيّروا
  useEffect(() => {
    let cancelled = false
    if (operationType !== 'تشغيل' || !equipmentId || !supplierId) {
      setPriceInfo(null)
      return undefined
    }
    supabase.rpc('operation_price_info', { p_equipment_id: equipmentId, p_supplier_id: supplierId }).then(({ data, error }) => {
      if (!cancelled) setPriceInfo(error ? null : data)
    })
    return () => {
      cancelled = true
    }
  }, [operationType, equipmentId, supplierId])
  // أسعار إضافية للمعدة (حسب الموقع / طريقة الحساب): خانة «طريقة الحساب» بتظهر بس لو المعدة ليها حساب تاني غير الأساسي
  // (باليومية لمعدات المتر، وبالمتر لمعدات الساعة). غير كده الفورم بيشتغل زي ما هو بالظبط.
  const naturalMeter = selectedEquipment?.pricingType === 'per_meter'
  const extraSet = (selectedEquipment && extraBases[selectedEquipment.value]) || []
  const primaryBasis = naturalMeter ? 'meter' : 'hour'
  const altBasis = naturalMeter ? 'day' : 'meter'
  const hasAlt = !!selectedEquipment && !isWaterCar(selectedEquipment) && extraSet.includes(altBasis)
  const basis = hasAlt && calcBasis === altBasis ? altBasis : primaryBasis
  const useAlt = hasAlt && basis === altBasis
  const isPerMeter = useAlt ? altBasis === 'meter' : naturalMeter
  // لو في أسعار إضافية لطريقة الحساب الحالية، السيستم بيختار السعر المناسب لموقع العميل وقت الحفظ
  const lineCovers = extraSet.includes(isPerMeter ? 'meter' : naturalMeter ? 'day' : 'hour')
  const equipmentHasNoPrice =
    selectedEquipment && !isPerMeter && !selectedEquipment.rate && !priceInfo?.has_price && !lineCovers
  const specialHourly = Number(priceInfo?.hourly) > 0 ? Number(priceInfo.hourly) : 0
  const specialMeter = Number(priceInfo?.meter) > 0 ? Number(priceInfo.meter) : 0
  // عربية مياه: الوجهة اختيارية والسعر سعر العربية (أو سعر خاص ليها على الوجهة)
  const isWater = !useAlt && isPerMeter && !!selectedEquipment && isWaterCar(selectedEquipment)

  const [haulRouteId, setHaulRouteId] = useState('')
  const [routeOptions, setRouteOptions] = useState([]) // [{id, name, rate}] — rate = سعر الوجهة الافتراضي
  const [carRouteRates, setCarRouteRates] = useState({}) // route_id → سعر خاص للعربية دي على الوجهة دي

  // لما تتغير عربية المياه المختارة: هات الوجهات، وأسعارها الخاصة للعربية دي، ووجهتها الافتراضية (مختارة مسبقًا)
  useEffect(() => {
    let cancelled = false
    async function loadRoutes() {
      if (!isWater) {
        setHaulRouteId('')
        setRouteOptions([])
        setCarRouteRates({})
        return
      }
      const eqId = selectedEquipment.value
      const [{ data: routes }, { data: rates }, { data: eqRow }] = await Promise.all([
        supabase.from('haul_routes').select('id, name, rate').eq('status', 'نشط').order('name'),
        supabase.from('equipment_route_rates').select('route_id, rate').eq('equipment_id', eqId),
        supabase.from('equipment').select('default_haul_route_id').eq('id', eqId).single(),
      ])
      if (cancelled) return
      const rows = (routes || []).map((r) => ({ id: r.id, name: r.name, rate: r.rate }))
      setRouteOptions(rows)
      const map = {}
      ;(rates || []).forEach((r) => {
        if (Number(r.rate) > 0) map[r.route_id] = Number(r.rate)
      })
      setCarRouteRates(map)
      const def = eqRow?.default_haul_route_id
      setHaulRouteId(def && rows.some((r) => r.id === def) ? String(def) : '')
    }
    loadRoutes()
    return () => { cancelled = true }
  }, [selectedEquipment?.value, isWater])

  const selectedRoute = routeOptions.find((r) => String(r.id) === String(haulRouteId))

  // نفس ترتيب القاعدة: سعر خاص للعربية على الوجهة ← سعر العربية ← سعر الوجهة الافتراضي ← السعر العام
  const ownRate = Number(selectedEquipment?.meterRate) || 0
  const routeOverride = isWater && haulRouteId ? carRouteRates[Number(haulRouteId)] || 0 : 0
  const routeDefault = Number(selectedRoute?.rate) || 0
  const priceSource = !isPerMeter
    ? ''
    : specialMeter > 0
    ? 'supplier'
    : routeOverride > 0
    ? 'route-override'
    : lineCovers
    ? 'lines'
    : ownRate > 0
    ? 'car'
    : isWater && routeDefault > 0
    ? 'route-default'
    : 'global'
  const effectiveMeterPrice = !isPerMeter
    ? 0
    : priceSource === 'supplier'
    ? specialMeter
    : priceSource === 'route-override'
    ? routeOverride
    : priceSource === 'car' || priceSource === 'lines'
    ? ownRate
    : priceSource === 'route-default'
    ? routeDefault
    : Number(meterPrice) || 0

  // التكعيب بيتعبّى تلقائي من تكعيب العربية الثابت لما تختارها، وتقدر تغيّره في العملية دي.
  // ولما تبدّل العربية، تكعيب العربية اللي قبلها مايفضلش (بيتفضّى لو العربية الجديدة ملهاش تكعيب ثابت).
  useEffect(() => {
    if (!equipmentId) return
    const def = isPerMeter ? selectedEquipment?.defaultCubic : null
    setCubicCapacityUsed(def ? String(def) : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipmentId, selectedEquipment?.defaultCubic, isPerMeter])

  function resetForm() {
    // الدفعة بتتفضّى خالص بعد كل مرة (المورد كمان) — التاريخ بس هو اللي بيفضل
    if (formId === 'advance') setSupplierId('')
    setHours('')
    setTripCount('')
    setCubicCapacityUsed(isPerMeter && selectedEquipment?.defaultCubic ? String(selectedEquipment.defaultCubic) : '')
    setFuelLiters('')
    setAdvanceAmount('')
    setNotes('')
    setAttachmentFile(null)
    // التاريخ والمورد والعميل والمعدة (ومعدة السولار في فورم السولار) بيفضلوا زي ما اخترتهم لحد ما تغيّرهم —
    // الكميات والبيان بس هما اللي بيتفضّوا
    setSavedOperationId(null)
    setSavedSummary(null)
    setDuplicateWarning(null)
    setDateWarning(null)
  }

  // زرار «تفريغ الحقول»: بيفضّي كل حاجة في الفورم الحالي (المورد والعميل والمعدة كمان) وينسى ذاكرته
  function clearAllFields() {
    resetForm()
    setSupplierId('')
    setClientId('')
    setEquipmentId('')
    setFuelEquipmentId('')
    setCalcBasis('')
    memoryRef.current[formId] = {}
  }

  async function handleSubmit(e) {
    e.preventDefault()

    if (!supplierId) {
      showToast('اختر المورد', 'error')
      return
    }

    // تاريخ في المستقبل (غالبًا غلطة كتابة زي سنة غلط) هيدخل في حسابات شهر ماجاش لسه
    if (date > localDate(new Date(Date.now() + 86400000))) {
      showToast('التاريخ ده في المستقبل، راجع التاريخ', 'error')
      return
    }

    if (operationType === 'تشغيل') {
      if (!clientId || !equipmentId) {
        showToast('اختر العميل والمعدة', 'error')
        return
      }
      if (equipmentHasNoPrice) {
        showToast('هذه المعدة بدون سعر ساعة محدد، تواصل مع مدير النظام أولًا', 'error')
        return
      }
      if (isPerMeter && (!tripCount || !cubicCapacityUsed)) {
        showToast('أدخل عدد النقلات والتكعيب', 'error')
        return
      }
      if (isPerMeter && !effectiveMeterPrice && !priceInfo?.has_special && !lineCovers) {
        showToast('هذه العربية بدون سعر متر محدد، حددها من صفحة المعدات أولًا', 'error')
        return
      }
      if (!isPerMeter && !hours) {
        showToast('أدخل عدد الساعات/النقلات', 'error')
        return
      }
    }

    if (operationType === 'سولار' && !fuelLiters) {
      showToast('أدخل كمية السولار', 'error')
      return
    }
    // لو سعر السولار ما اتحمّلش (أو صفر)، العملية كانت بتتسجّل بقيمة صفر من غير ما حد يعرف
    if (operationType === 'سولار' && !(Number(fuelPrice) > 0)) {
      showToast('سعر السولار مش محدد في الإعدادات، تواصل مع مدير النظام', 'error')
      return
    }
    if (operationType === 'سلفة' && !advanceAmount) {
      showToast('أدخل مبلغ الدفعة', 'error')
      return
    }

    setLoading(true)

    const payload = {
      operation_type: operationType,
      operation_date: date,
      supplier_id: supplierId,
      client_id: operationType === 'تشغيل' ? clientId || null : null,
      equipment_id: operationType === 'تشغيل' ? equipmentId || null : operationType === 'سولار' ? fuelEquipmentId || null : null,
      hours: operationType === 'تشغيل' && !isPerMeter ? parseFloat(hours) : null,
      hourly_rate_used: operationType === 'تشغيل' && !isPerMeter ? specialHourly || selectedEquipment?.rate || null : null,
      trip_count: operationType === 'تشغيل' && isPerMeter ? parseFloat(tripCount) : null,
      cubic_capacity_used: operationType === 'تشغيل' && isPerMeter ? parseFloat(cubicCapacityUsed) : null,
      meter_price_used:
        operationType === 'تشغيل' && isPerMeter ? effectiveMeterPrice : null,
      haul_route_id: operationType === 'تشغيل' && isWater && haulRouteId ? Number(haulRouteId) : null,
      fuel_liters: operationType === 'سولار' ? parseFloat(fuelLiters) : null,
      fuel_price_used: operationType === 'سولار' ? fuelPrice : null,
      advance_amount: operationType === 'سلفة' ? parseFloat(advanceAmount) : null,
      notes: notes || null,
      created_by: currentUser.id,
      tax_exempt: suppliers.find((s) => s.value === supplierId)?.tax_exempt || false,
    }

    // تاريخ أقدم من 30 يوم (بيشمل غلطة السنة زي 2025 بدل 2026): نسأل قبل ما نحفظ
    const ageDays = Math.round((Date.parse(localDate()) - Date.parse(payload.operation_date)) / 86400000)
    if (ageDays > 30) {
      setLoading(false)
      setDateWarning({ payload, days: ageDays })
      return
    }

    await checkDuplicateAndSave(payload)
  }

  async function checkDuplicateAndSave(payload) {
    // بندوّر على عملية نشطة مطابقة تمامًا (نفس التاريخ/المورد/العميل/المعدة/الساعات أو النقلات)
    // قبل ما نحفظ، عشان نلفت نظر المستخدم لو ضغط حفظ مرتين بالغلط لنفس العملية بالظبط
    setCheckingDuplicate(true)
    let dupQuery = supabase
      .from('operations')
      .select('id')
      .eq('is_active', true)
      .eq('operation_type', payload.operation_type)
      .eq('operation_date', payload.operation_date)
      .eq('supplier_id', payload.supplier_id)

    if (payload.client_id) dupQuery = dupQuery.eq('client_id', payload.client_id)
    else dupQuery = dupQuery.is('client_id', null)

    if (payload.equipment_id) dupQuery = dupQuery.eq('equipment_id', payload.equipment_id)
    else dupQuery = dupQuery.is('equipment_id', null)

    if (payload.hours != null) dupQuery = dupQuery.eq('hours', payload.hours)
    if (payload.trip_count != null) dupQuery = dupQuery.eq('trip_count', payload.trip_count)
    if (payload.fuel_liters != null) dupQuery = dupQuery.eq('fuel_liters', payload.fuel_liters)
    if (payload.advance_amount != null) dupQuery = dupQuery.eq('advance_amount', payload.advance_amount)

    const { data: existing } = await dupQuery.limit(1)
    setCheckingDuplicate(false)

    if (existing && existing.length > 0) {
      setLoading(false)
      setDuplicateWarning(payload)
      return
    }

    await saveOperation(payload)
  }

  useEffect(() => {
    if (!isManager) return undefined
    let cancelled = false
    supabase.from('money_accounts').select('id, name, kind').eq('is_active', true).order('id').then(({ data, error }) => {
      if (!cancelled && !error) setMoneyAccounts(data || [])
    }, () => {})
    return () => { cancelled = true }
  }, [isManager])

  // بيحفظ العملية المحجوبة كطلب بانتظار الموافقة (جدول منفصل، مش بيدخل في أي حساب). بيرجّع true لو اتحفظ.
  // لو الميزة مش متفعّلة (جدول الطلبات مش موجود) أو الخطأ مش خطأ تاريخ، بيرجّع false والخطأ الأصلي بيظهر زي الأول.
  async function submitApprovalRequest(payload, errorMessage) {
    const reason = blockedReason(errorMessage)
    if (!reason) return false
    const labelOf = (list, id) => list.find((x) => x.value === id)?.label || null
    const clean = { ...payload }
    ;['created_by', 'tax_exempt', 'hourly_rate_used', 'meter_price_used', 'fuel_price_used'].forEach((k) => delete clean[k]) // الأسعار بتتحسب وقت القبول
    // طلب مطابق معلّق؟ ماننشئش تاني (ضغطة مزدوجة)
    const { data: pend, error: pendErr } = await supabase
      .from('operation_requests')
      .select('payload')
      .eq('status', 'pending')
      .eq('operation_date', clean.operation_date)
      .eq('supplier_id', clean.supplier_id)
    if (pendErr) return false
    const keys = ['operation_type', 'client_id', 'equipment_id', 'hours', 'trip_count', 'cubic_capacity_used', 'fuel_liters']
    const same = (pend || []).some((r) => keys.every((k) => String(r.payload?.[k] ?? '') === String(clean[k] ?? '')))
    if (same) {
      showToast(AP.duplicatePending, 'error')
      return true
    }
    const { error: insErr } = await supabase.from('operation_requests').insert({
      requested_by: currentUser.id,
      operation_date: clean.operation_date,
      supplier_id: clean.supplier_id,
      payload: clean,
      labels: { supplier: labelOf(suppliers, clean.supplier_id), client: labelOf(clients, clean.client_id), equipment: labelOf(equipment, clean.equipment_id) },
      block_reason: reason.code,
      block_detail: reason.detail,
      user_note: clean.notes || null,
    })
    if (insErr) return false
    if (attachmentFile) showToast(AP.attachmentNote, 'success')
    setApprovalDialog({ reason: apReasonText({ block_reason: reason.code, block_detail: reason.detail }) })
    apNotify()
    return true
  }

  async function saveOperation(payload) {
    setLoading(true)

    // .select() بترجعلنا صف العملية بعد الإضافة عشان ناخد الـid
    const { data: inserted, error } = await supabase
      .from('operations')
      .insert(payload)
      .select('id')
      .single()

    setLoading(false)

    if (error) {
      if (await handleSessionExpired(error)) return // التطبيق هيرجّعك لشاشة الدخول برسالة
      // تاريخ محجوب (خارج المدة أو فترة معتمدة): غير المدير بيتحفظ له طلب بانتظار موافقة المدير (لو ميزة الطلبات متفعّلة)
      if (!isManager && (await submitApprovalRequest(payload, error.message))) return
      showToast('حدث خطأ أثناء الحفظ: ' + error.message, 'error')
      return
    }

    showToast('تم حفظ العملية بنجاح', 'success')

    // ربط الدفعة بالخزنة (لو المدير اختار). لو الربط فشل العملية نفسها اتسجلت وماتتأثرش، بنبلّغ بس.
    if (payload.operation_type === 'سلفة' && moneyAccountId && inserted?.id) {
      const { error: linkError } = await supabase.from('operation_money_source').insert({ operation_id: inserted.id, account_id: Number(moneyAccountId), created_by: currentUser.id })
      if (linkError) showToast('الدفعة اتسجلت، لكن ما اتربطتش بالخزنة: ' + linkError.message, 'error')
    }
    setMoneyAccountId('')

    // ملخص اللي اتسجّل بالظبط (من الـpayload اللي اتبعت فعلًا للقاعدة)
    const labelOf = (list, id) => list.find((x) => x.value === id)?.label
    const typeLabel = ALL_TYPES.find((t) => t.value === payload.operation_type)?.label || payload.operation_type
    const summaryRows = [
      ['النوع', typeLabel],
      ['المورد', labelOf(suppliers, payload.supplier_id) || '—'],
      ['التاريخ', fmtDate(payload.operation_date)],
    ]
    if (payload.operation_type === 'تشغيل') {
      summaryRows.push(['العميل', labelOf(clients, payload.client_id) || '—'])
      summaryRows.push(['المعدة', labelOf(equipment, payload.equipment_id) || '—'])
      if (useAlt) summaryRows.push(['طريقة الحساب', basis === 'day' ? 'باليومية' : 'بالمتر'])
      summaryRows.push(
        payload.trip_count != null
          ? ['النقلات × التكعيب', `${payload.trip_count} × ${payload.cubic_capacity_used}`]
          : ['الساعات', payload.hours]
      )
    } else if (payload.operation_type === 'سولار') {
      summaryRows.push(['المعدة', labelOf(equipment, payload.equipment_id) || 'بدون معدة'])
      summaryRows.push(['كمية السولار', `${payload.fuel_liters} لتر`])
    } else {
      summaryRows.push(['مبلغ الدفعة', payload.advance_amount])
    }
    if (payload.notes) summaryRows.push(['البيان', payload.notes])
    setSavedSummary(summaryRows)

    // لو المستخدم اختار ملف قبل ما يدوس حفظ، نرفعه على طول
    if (attachmentFile) {
      await uploadAttachment(inserted.id, attachmentFile)
    }

    setSavedOperationId(inserted.id)
  }

  async function uploadAttachment(operationId, file) {
    setUploadingAttachment(true)

    // مفاتيح التخزين (Storage) بتقبل بس حروف إنجليزية وأرقام ورموز بسيطة -
    // فبنستخدم اسم آمن للمسار مع الحفاظ على الامتداد، والاسم الأصلي بالعربي
    // بيتخزن لوحده في العمود file_name عشان يفضل يظهر للمستخدم زي ما هو
    const extMatch = file.name.match(/\.[^.]+$/)
    const ext = extMatch ? extMatch[0] : ''
    const safeName = `${Date.now()}${ext}`
    const path = `operations/${operationId}/${safeName}`

    const { error: uploadError } = await supabase.storage.from('attachments').upload(path, file)

    if (uploadError) {
      showToast('حدث خطأ أثناء رفع المرفق: ' + uploadError.message, 'error')
      setUploadingAttachment(false)
      return
    }

    const { data: inserted, error: dbError } = await supabase.from('operation_attachments').insert({
      operation_id: operationId,
      file_path: path,
      file_name: file.name,
      uploaded_by: currentUser.id,
    })

    setUploadingAttachment(false)

    if (dbError) {
      showToast('حدث خطأ أثناء حفظ المرفق: ' + dbError.message, 'error')
      return
    }

    showToast('تم إرفاق الملف بنجاح', 'success')
  }

  async function handleAttachAfterSave(e) {
    const file = e.target.files[0]
    if (!file || !savedOperationId) return
    await uploadAttachment(savedOperationId, file)
    e.target.value = ''
  }

  const totalMetersPreview =
    tripCount && cubicCapacityUsed
      ? (parseFloat(tripCount) * parseFloat(cubicCapacityUsed)).toLocaleString('en-US')
      : '—'

  // بعد الحفظ الناجح: نعرض شاشة تأكيد + رفع مرفق + زرار تسجيل عملية جديدة
  if (savedOperationId) {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm p-8 text-center space-y-5">
          <div className="text-green-600 text-3xl">✓</div>
          <h2 className="text-lg font-bold text-[var(--text-dark)]">تم حفظ العملية بنجاح</h2>

          {savedSummary && (
            <div className="max-w-sm mx-auto text-right">
              <p className="text-xs text-[var(--muted)] mb-1.5">راجع اللي اتسجّل:</p>
              <div className="bg-[var(--bg-light)] border border-[var(--border)] rounded-lg divide-y divide-[var(--border)] text-sm">
                {savedSummary.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2">
                    <span className="text-[var(--muted)] shrink-0">{k}</span>
                    <span className="font-semibold text-[var(--text-dark)] text-left break-words">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="max-w-sm mx-auto text-right">
            <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
              إرفاق صورة/ملف (اختياري)
            </label>
            <label className="block w-full text-sm px-4 py-3 rounded-md bg-[var(--bg-light)] border border-dashed border-[var(--border)] text-[var(--muted)] text-center cursor-pointer hover:bg-[var(--border)] transition-colors">
              {uploadingAttachment ? 'جارٍ الرفع...' : '📎 اختر ملف أو صورة'}
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleAttachAfterSave}
                disabled={uploadingAttachment}
                className="hidden"
              />
            </label>
          </div>

          <button
            onClick={resetForm}
            className="w-full max-w-sm mx-auto block py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors"
          >
            تسجيل عملية جديدة
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="masaha-form-layout">
      {approvalDialog && (
        <ApprovalDialog
          reason={approvalDialog.reason}
          onView={() => { setApprovalDialog(null); resetForm(); if (onNavigate) onNavigate('myRequests') }}
          onClose={() => { setApprovalDialog(null); resetForm() }}
        />
      )}
      <AnimatedFormBackground title={workType ? WORK_TYPES[workType].title : "تسجيل عملية جديدة"}>
        <div className="p-8">
          <div className={`masaha-typecards ${workType ? 'hidden' : ''}`}>
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setOperationType(t.value)}
                aria-pressed={operationType === t.value}
                className={`masaha-typecard${operationType === t.value ? ' is-on' : ''}`}
              >
                <span className="masaha-typecard-ic"><MasahaIcon name={TYPE_ICONS[t.value] || 'file'} /></span>
                <span className="masaha-typecard-tx">
                  <b>{t.label}</b>
                  <small>{TYPE_HINTS[t.value] || ''}</small>
                </span>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="masaha-fields space-y-4">
            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">التاريخ</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
              />
              {date !== localDate() && (
                <p className="text-xs text-[var(--accent-text)] mt-1.5">
                  ⚠️ التاريخ مش النهاردة — لسه محدد آخر تاريخ اخترته قبل كده
                </p>
              )}
            </div>

            <SearchableSelect
              label="المورد"
              options={suppliers}
              value={supplierId}
              onChange={(v) => {
                setSupplierId(v)
                remember({ supplierId: v })
              }}
              placeholder="اختر المورد"
            />
            {supplierId && (
              <p className="text-xs text-[var(--link)] font-semibold -mt-2">
                ✅ هتتسجل على مورد: {suppliers.find((s) => s.value === supplierId)?.label || '—'} — تأكد إنه صح قبل الحفظ
              </p>
            )}

            {operationType === 'تشغيل' && (
              <>
                <SearchableSelect
                  label="العميل"
                  options={clients}
                  value={clientId}
                  onChange={(v) => {
                    setClientId(v)
                    remember({ clientId: v })
                  }}
                  placeholder="اختر العميل"
                />
                {/* equipment.length > 0: ما نعرضش التنبيه قبل ما المعدات تتحمّل (كان بيظهر ثانية ويختفي) */}
                {workType && equipment.length > 0 && visibleEquipment.length === 0 && (
                  <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">
                    مفيش معدات مسجّلة للصفحة دي ({WORK_TYPES[workType].hint}).{' '}
                    {workType === 'water'
                      ? 'من «الموردين والعملاء والمعدات» ← تعديل العربية ← فعّل «عربية مياه (بتشتغل على وجهات)».'
                      : 'ضيفها من «الموردين والعملاء والمعدات».'}
                  </div>
                )}
                <SearchableSelect
                  label="المعدة"
                  options={visibleEquipment}
                  value={equipmentId}
                  onChange={(v) => {
                    setEquipmentId(v)
                    remember({ equipmentId: v })
                  }}
                  placeholder="اختر المعدة"
                />

                {hasAlt && (
                  <div>
                    <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">طريقة الحساب</label>
                    <div className="flex gap-2">
                      {[
                        { v: primaryBasis, label: naturalMeter ? 'بالمتر' : 'باليومية' },
                        { v: altBasis, label: naturalMeter ? 'باليومية' : 'بالمتر' },
                      ].map((o) => (
                        <button
                          key={o.v}
                          type="button"
                          onClick={() => {
                            setCalcBasis(o.v === altBasis ? altBasis : '')
                            remember({ calcBasis: o.v === altBasis ? altBasis : '' })
                          }}
                          className={`flex-1 px-3.5 py-2.5 rounded-md text-sm font-semibold border transition-colors ${
                            basis === o.v
                              ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                              : 'bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {equipmentHasNoPrice && (
                  <div className="px-4 py-3 rounded-md bg-red-50 border border-red-200 text-red-600 text-sm">
                    هذه المعدة بدون سعر ساعة محدد (لا سعر عام ولا سعر خاص للمورد المختار). تواصل مع مدير النظام قبل تسجيل عملية عليها.
                  </div>
                )}

                {selectedEquipment && !isPerMeter && !equipmentHasNoPrice && (
                  <NumberField label="عدد الساعات/النقلات" value={hours} onChange={setHours} />
                )}
                {isManager && !isPerMeter && specialHourly > 0 && !useAlt && (
                  <p className="text-xs text-[var(--muted)]">سعر خاص للمورد ده على المعدة دي: {specialHourly} جنيه/ساعة</p>
                )}
                {isManager && !isPerMeter && lineCovers && (
                  <p className="text-xs text-[var(--muted)]">
                    {useAlt ? 'السعر هيتحدد من أسعار المعدة (باليومية) حسب موقع المستخدم اللي بيسجّل' : 'السعر هيتحدد من أسعار المعدة حسب موقع المستخدم اللي بيسجّل لو ليها سعر خاص بالموقع'}
                  </p>
                )}

                {selectedEquipment && isPerMeter && (
                  <>
                    {isWater && (
                      <div>
                        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                          وجهة التحميل (اختياري)
                        </label>
                        <select
                          value={haulRouteId}
                          onChange={(e) => setHaulRouteId(e.target.value)}
                          className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                        >
                          <option value="">بدون وجهة</option>
                          {routeOptions.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <NumberField label="عدد النقلات" value={tripCount} onChange={setTripCount} />
                    <NumberField
                      label="التكعيب (متر مكعب)"
                      value={cubicCapacityUsed}
                      onChange={setCubicCapacityUsed}
                    />
                    {selectedEquipment.defaultCubic && (
                      <p className="text-xs text-[var(--muted)] -mt-2">
                        تكعيب العربية الثابت: {selectedEquipment.defaultCubic} م³
                        {cubicCapacityUsed !== '' && Number(cubicCapacityUsed) !== selectedEquipment.defaultCubic && (
                          <span className="text-amber-700 font-semibold"> — غيّرته للعملية دي بس</span>
                        )}
                      </p>
                    )}
                    <div className="px-4 py-3 rounded-md bg-[var(--bg-light)] border border-[var(--border)] flex justify-between items-center">
                      <span className="text-[var(--muted)] text-sm font-semibold">إجمالي الأمتار</span>
                      <span className="text-[var(--text-dark)] font-bold text-lg">{totalMetersPreview}</span>
                    </div>
                    {isManager && (
                      <p className="text-xs text-[var(--muted)]">
                        {priceSource === 'supplier'
                          ? `سعر خاص للمورد ده على العربية دي: ${effectiveMeterPrice} جنيه`
                          : priceSource === 'route-override'
                          ? `سعر العربية دي على الوجهة دي: ${effectiveMeterPrice} جنيه`
                          : priceSource === 'car'
                          ? `سعر المتر لهذه العربية: ${effectiveMeterPrice} جنيه`
                          : priceSource === 'lines'
                          ? useAlt
                            ? 'السعر هيتحدد من أسعار المعدة (بالمتر) حسب موقع المستخدم اللي بيسجّل'
                            : `السعر هيتحدد حسب موقع المستخدم اللي بيسجّل من أسعار المعدة (السعر الأساسي: ${ownRate} جنيه)`
                          : priceSource === 'route-default'
                          ? `العربية ملهاش سعر خاص — سعر الوجهة: ${effectiveMeterPrice} جنيه`
                          : `سعر المتر العام: ${meterPrice} جنيه — من شاشة الإعدادات`}
                      </p>
                    )}
                  </>
                )}
              </>
            )}

            {operationType === 'سولار' && (
              <>
                <SearchableSelect
                  label="المعدة (اختياري)"
                  options={equipment}
                  value={fuelEquipmentId}
                  onChange={(v) => {
                    setFuelEquipmentId(v)
                    remember({ fuelEquipmentId: v })
                  }}
                  placeholder="اختر المعدة اللي اتعبّت"
                />
                <p className="text-xs font-semibold -mt-2" style={{ color: fuelEquipmentId ? 'var(--link)' : 'var(--muted)' }}>
                  {fuelEquipmentId
                    ? `✅ السولار هيتسجل على معدة: ${equipment.find((x) => x.value === fuelEquipmentId)?.label || '—'}`
                    : 'ℹ️ مفيش معدة محددة — السولار هيتسجل من غير معدة'}
                </p>
                <NumberField
                  label={isManager ? `كمية السولار (لتر) — السعر الحالي: ${fuelPrice} جنيه/لتر` : 'كمية السولار (لتر)'}
                  value={fuelLiters}
                  onChange={setFuelLiters}
                />
              </>
            )}

            {operationType === 'سلفة' && (
              <CurrencyField label="مبلغ الدفعة" value={advanceAmount} onChange={setAdvanceAmount} />
            )}

            {operationType === 'سلفة' && isManager && moneyAccounts.length > 0 && (
              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">خرجت من (خزنة أو بنك) — اختياري</label>
                <select
                  value={moneyAccountId}
                  onChange={(e) => setMoneyAccountId(e.target.value)}
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm"
                >
                  <option value="">من غير تحديد خزنة</option>
                  {moneyAccounts.map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">البيان (اختياري)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">
                مرفق (صورة فاتورة/إيصال — اختياري)
              </label>
              <label className="block w-full text-sm px-4 py-3 rounded-md bg-[var(--bg-light)] border border-dashed border-[var(--border)] text-[var(--muted)] text-center cursor-pointer hover:bg-[var(--border)] transition-colors">
                {attachmentFile ? `📎 ${attachmentFile.name}` : '📎 اختر ملف أو صورة'}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setAttachmentFile(e.target.files[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            {dateWarning && (
              <div className="p-4 rounded-md bg-amber-50 border border-amber-300 space-y-2.5">
                <p className="text-sm text-amber-800 font-semibold">
                  ⚠️ التاريخ ({fmtDate(dateWarning.payload.operation_date)}) أقدم من النهارده بـ {dateWarning.days} يوم. غلطة في السنة أو اليوم؟ متأكد إنك عاوز تسجلها بالتاريخ ده؟
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const payload = dateWarning.payload
                      setDateWarning(null)
                      setLoading(true)
                      await checkDuplicateAndSave(payload)
                    }}
                    className="flex-1 py-2 rounded-md bg-amber-600 text-white font-semibold text-sm hover:bg-amber-700 transition-colors"
                  >
                    أيوه، احفظ بالتاريخ ده
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateWarning(null)}
                    className="flex-1 py-2 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-semibold text-sm hover:bg-amber-200 transition-colors"
                  >
                    لأ، هراجع التاريخ
                  </button>
                </div>
              </div>
            )}

            {duplicateWarning && (
              <div className="p-4 rounded-md bg-amber-50 border border-amber-300 space-y-2.5">
                <p className="text-sm text-amber-800 font-semibold">
                  ⚠️ فيه عملية مسجّلة قبل كده بنفس التاريخ والمورد والتفاصيل بالظبط. متأكد إنك عاوز تسجلها تاني؟
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const payload = duplicateWarning
                      setDuplicateWarning(null)
                      await saveOperation(payload)
                    }}
                    className="flex-1 py-2 rounded-md bg-amber-600 text-white font-semibold text-sm hover:bg-amber-700 transition-colors"
                  >
                    احفظ برضه
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateWarning(null)}
                    className="flex-1 py-2 rounded-md bg-amber-100 border border-amber-300 text-amber-900 font-semibold text-sm hover:bg-amber-200 transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            <LiveEntry kind="operation" user={currentUser} draft={{
              operation_type: operationType, operation_date: date, supplier_id: supplierId, client_id: clientId, equipment_id: operationType === 'سولار' ? fuelEquipmentId : equipmentId,
              hours: operationType === 'تشغيل' && !isPerMeter ? parseFloat(hours) || 0 : null,
              hourly_rate_used: operationType === 'تشغيل' && !isPerMeter ? specialHourly || selectedEquipment?.rate || 0 : null,
              trip_count: operationType === 'تشغيل' && isPerMeter ? parseFloat(tripCount) || 0 : null,
              cubic_capacity_used: operationType === 'تشغيل' && isPerMeter ? parseFloat(cubicCapacityUsed) || 0 : null,
              meter_price_used: operationType === 'تشغيل' && isPerMeter ? effectiveMeterPrice : null,
              fuel_liters: operationType === 'سولار' ? parseFloat(fuelLiters) || 0 : null, fuel_price_used: operationType === 'سولار' ? fuelPrice : null,
              advance_amount: operationType === 'سلفة' ? parseFloat(advanceAmount) || 0 : null,
              tax_exempt: suppliers.find((s) => s.value === supplierId)?.tax_exempt || false,
            }} />

            <div className="masaha-form-actions">
            <button
              type="submit"
              disabled={loading || checkingDuplicate || !!duplicateWarning || !!dateWarning}
              className="w-full py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm transition-all duration-200 hover:bg-[var(--primary-hover)] disabled:bg-[var(--muted)]"
            >
              {checkingDuplicate ? 'جارٍ التحقق...' : loading ? 'جارٍ الحفظ...' : 'حفظ العملية'}
            </button>

            <button
              type="button"
              onClick={clearAllFields}
              className="w-full py-2.5 rounded-md bg-transparent border border-[var(--border)] text-[var(--muted)] font-semibold text-sm hover:border-[var(--accent)] hover:text-[var(--text-dark)] transition-colors"
            >
              تفريغ الحقول
            </button>
            </div>
          </form>
        </div>
      </AnimatedFormBackground>
      <MasahaSummary title="ملخص العملية" items={[
 ['التاريخ',fmtDate(date)],['المورد',suppliers.find(x=>String(x.value)===String(supplierId))?.label],
 ...(operationType==='تشغيل'?[['العميل',clients.find(x=>String(x.value)===String(clientId))?.label],['المعدة',selectedEquipment?.label],...(isManager&&selectedEquipment?[[isPerMeter?'سعر المتر المرجعي':'سعر الساعة المرجعي',lineCovers?'حسب الموقع عند الحفظ':Number(isPerMeter?effectiveMeterPrice:(specialHourly||selectedEquipment.rate))>0?Number(isPerMeter?effectiveMeterPrice:(specialHourly||selectedEquipment.rate)).toLocaleString('en-US')+' ج.م':'غير محدد']]:[]),...(isPerMeter?[['النقلات',tripCount],['تكعيب النقلة',cubicCapacityUsed?cubicCapacityUsed+' م³':'—'],['إجمالي الكمية',totalMetersPreview+' م³']]:[['الساعات / النقلات',hours]])]:operationType==='سولار'?[['كمية السولار',fuelLiters?fuelLiters+' لتر':'—']]:[['مبلغ الدفعة',advanceAmount?Number(advanceAmount).toLocaleString('en-US')+' ج.م':'—']])
 ]} note={operationType==='تشغيل'?'قيمة التشغيل والضريبة تتبع الأسعار والقواعد الحالية عند الحفظ. يظهر ملخص العملية المسجلة بعد الحفظ.':undefined}/>
    </div>
  )
}