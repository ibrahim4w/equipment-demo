/* ============================================================
   نسخة العرض (ديمو) — بديل كامل لـ Supabase
   بيانات وهمية جاهزة، مفيش قاعدة بيانات ولا إنترنت ولا أي بيانات حقيقية.
   أي إضافة أو تعديل في الديمو بيحصل في الذاكرة بس، وأول ما الصفحة تتعمل reload بترجع زي ما كانت.
   ============================================================ */
import { DB } from './demoData'
import { accRpc } from './accountingMock'
import { getMode } from './demoMode'
import { computeOperationValues, computeSupplyValues } from './demoCompute'
import { postFor, postTransfer, reverseFor } from './demoPosting'
const POSTING = new Set(['operations', 'supplies', 'fuel_stock_movements', 'money_movements'])

const clone = (o) => JSON.parse(JSON.stringify(o))
const store = clone(DB)
let seq = 900000

/* التواريخ بتتزحزح لأقرب "النهارده"، فالنسخة التجريبية دايمًا بتبان شغالة الأسبوع الحالي */
const BASE_DAY = '2026-12-02'
const DATE_KEYS = new Set(['operation_date', 'supply_date', 'movement_date', 'adjustment_date', 'as_of_date', 'from_date', 'changed_at', 'created_at', 'decided_at', 'user_seen_at', 'read_at'])
const shiftDays = (() => {
  const b = new Date(BASE_DAY + 'T00:00:00')
  const now = new Date()
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((t - b) / 86400000)
})()
const pad2 = (x) => String(x).padStart(2, '0')
function shiftValue(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return v
  const d = new Date(v.slice(0, 10) + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return v
  d.setDate(d.getDate() + shiftDays)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` + v.slice(10)
}
if (shiftDays) {
  Object.values(store).forEach((rows) => {
    if (!Array.isArray(rows)) return
    rows.forEach((r) => {
      if (!r || typeof r !== 'object') return
      Object.keys(r).forEach((k) => { if (DATE_KEYS.has(k)) r[k] = shiftValue(r[k]) })
    })
  })
}

const ROLE_NAMES = {
  manager: 'أحمد عبد الرحمن',
  operations: 'محمود سيد',
  fuel: 'سيد علي',
}
const demoRole = () => {
  try { return localStorage.getItem('demoRole') || 'manager' } catch { return 'manager' }
}

// الدور الحالي: بنعدّل بروفايل u1 على حسب الاختيار في شريط الديمو
export function table(name) {
  return store[name] || (store[name] = [])
}

// كل دور بيدخل بحساب صاحبه، عشان شاشات التشغيل والسولار تبان ببياناتها
const ROLE_USER = { manager: 'u1', operations: 'u2', fuel: 'u3' }
const currentUserId = () => ROLE_USER[demoRole()] || 'u1'

const same = (a, b) => {
  if (a === b) return true
  if (a == null || b == null) return a == null && b == null
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b)
  return String(a) === String(b)
}
const cmp = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const an = Number(a), bn = Number(b)
  if (!Number.isNaN(an) && !Number.isNaN(bn) && String(a).trim() !== '' && String(b).trim() !== '') return an - bn
  return String(a ?? '').localeCompare(String(b ?? ''))
}

function makeQuery(name) {
  let list = table(name)
  let rows = list.slice()
  let orders = []
  let limitN = null
  let rangeV = null
  let singleMode = false
  let countMode = false
  let headMode = false
  let pending = null // {type,payload}

  const q = {}
  const keep = (k, test) => { rows = rows.filter((r) => r && (r[k] === undefined || test(r))); return q }

  q.select = (_cols, opts) => { if (opts && opts.count) countMode = true; if (opts && opts.head) headMode = true; return q }
  q.eq = (k, v) => keep(k, (r) => (typeof v === 'boolean' ? r[k] === v : same(r[k], v)))
  q.neq = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || !same(r[k], v))); return q }
  q.gt = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || cmp(r[k], v) > 0)); return q }
  q.gte = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || cmp(r[k], v) >= 0)); return q }
  q.lt = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || cmp(r[k], v) < 0)); return q }
  q.lte = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || cmp(r[k], v) <= 0)); return q }
  q.is = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || (v === null ? r[k] == null : same(r[k], v)))); return q }
  q.not = (k, op, v) => {
    if (op === 'is' && v === null) rows = rows.filter((r) => r && r[k] != null)
    else rows = rows.filter((r) => r && (r[k] === undefined || !same(r[k], v)))
    return q
  }
  q.in = (k, vs) => { const arr = (vs || []).map(String); rows = rows.filter((r) => r && (r[k] === undefined || arr.includes(String(r[k])))); return q }
  q.ilike = (k, pat) => { const t = String(pat).replace(/%/g, '').toLowerCase(); rows = rows.filter((r) => r && (r[k] === undefined || String(r[k] || '').toLowerCase().includes(t))); return q }
  q.like = q.ilike
  q.contains = (k, v) => { rows = rows.filter((r) => r && (r[k] === undefined || (Array.isArray(r[k]) ? v.every((x) => r[k].includes(x)) : true))); return q }
  q.overlaps = () => q
  q.match = (obj) => { Object.entries(obj || {}).forEach(([k, v]) => q.eq(k, v)); return q }
  q.textSearch = () => q
  q.or = (str) => {
    const parts = String(str).split(/,(?![^()]*\))/)
    const tests = parts.map((p) => {
      let m
      if ((m = p.match(/^(\w+)\.in\.\((.*)\)$/))) return (r) => m[2].split(',').map((s) => s.trim().replace(/^"|"$/g, '')).includes(String(r[m[1]]))
      if ((m = p.match(/^(\w+)\.ilike\.\*(.*)\*$/))) return (r) => String(r[m[1]] || '').toLowerCase().includes(m[2].toLowerCase())
      if ((m = p.match(/^(\w+)\.eq\.(.*)$/))) return (r) => same(r[m[1]], m[2])
      if ((m = p.match(/^(\w+)\.is\.null$/))) return (r) => r[m[1]] == null
      return () => false
    })
    rows = rows.filter((r) => r && tests.some((t) => t(r)))
    return q
  }
  q.order = (col, opts) => { orders.push({ col, asc: !opts || opts.ascending !== false }); return q }
  q.limit = (n) => { limitN = n; return q }
  q.range = (a, b) => { rangeV = [a, b]; return q }
  q.insert = (payload) => { pending = { type: 'insert', payload }; return q }
  q.update = (patch) => { pending = { type: 'update', patch }; return q }
  q.upsert = (payload) => { pending = { type: 'upsert', payload }; return q }
  q.delete = () => { pending = { type: 'delete' }; return q }
  q.csv = () => ''
  q.single = () => { singleMode = true; return q }
  q.maybeSingle = q.single
  q.abortSignal = () => q
  q.throwOnError = () => q

  function exec() {
    if (pending) return runMutation()
    let out = rows.slice()
    orders.forEach(({ col, asc }) => {
      out.sort((x, y) => (asc ? 1 : -1) * cmp(x[col], y[col]))
    })
    const total = out.length
    if (rangeV) out = out.slice(rangeV[0], rangeV[1] + 1)
    if (limitN != null) out = out.slice(0, limitN)
    if (headMode) out = []
    if (singleMode) return { data: out[0] || null, error: null, count: total }
    return { data: out, error: null, count: total }
  }

  function runMutation() {
    const p = pending
    if (p.type === 'insert' || p.type === 'upsert') {
      const items = Array.isArray(p.payload) ? p.payload : [p.payload]
      const created = items.map((it) => {
        seq += 1
        const row = { id: it.id ?? seq, created_at: new Date().toISOString(), ...it }
        if (name === 'operations' && it.operation_value === undefined) Object.assign(row, computeOperationValues(it), { is_active: true })
        if (name === 'supplies' && it.total_value === undefined) Object.assign(row, computeSupplyValues(it, table('supply_items')), { is_active: true })
        list.push(row)
        return row
      })
      rows = created
      if (getMode() === 'entries' && POSTING.has(name)) {
        const groups = {}
        created.forEach((r) => { if (name === 'money_movements' && r.transfer_group) (groups[r.transfer_group] = groups[r.transfer_group] || []).push(r); else postFor(table, name, r) })
        Object.values(groups).forEach((g) => postTransfer(table, g))
      }
      return singleMode ? { data: created[0], error: null } : { data: created, error: null }
    }
    if (p.type === 'update') {
      const targets = rows
      targets.forEach((r) => Object.assign(r, p.patch))
      if (getMode() === 'entries' && POSTING.has(name) && p.patch && p.patch.is_active === false) {
        const seen = new Set()
        targets.forEach((r) => {
          if (name === 'money_movements' && r.transfer_group) { if (seen.has(r.transfer_group)) return; seen.add(r.transfer_group); const out = targets.find((x) => x.transfer_group === r.transfer_group && x.direction === 'out') || r; reverseFor(table, name, out) } else reverseFor(table, name, r)
        })
      }
      return { data: targets, error: null }
    }
    if (p.type === 'delete') {
      rows.forEach((r) => { const i = list.indexOf(r); if (i >= 0) list.splice(i, 1) })
      return { data: rows, error: null }
    }
    return { data: null, error: null }
  }

  q.then = (res, rej) => Promise.resolve().then(exec).then(res, rej)
  q.catch = (rej) => q.then(undefined, rej)
  return q
}

// ============ الدوال (RPC) ============
const num = (v) => Number(v) || 0
const sumBy = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0)

function periodReport(from, to, ids) {
  const fromD = from || '1900-01-01'
  const toD = to || '2999-12-31'
  return table('suppliers')
    .filter((s) => !ids || ids.includes(s.id))
    .map((s) => {
      const all = table('operations').filter((o) => o.is_active !== false && o.supplier_id === s.id)
      const prev = all.filter((o) => o.operation_date < fromD)
      const inP = all.filter((o) => o.operation_date >= fromD && o.operation_date <= toD)
      const later = all.filter((o) => o.operation_date > toD && o.operation_type === 'سلفة')
      const adj = table('balance_adjustments').filter((a) => a.supplier_id === s.id && a.adjustment_date <= toD)
      return {
        supplier_id: s.id, name: s.name, code: s.code, status: s.is_active ? 'نشط' : 'موقوف',
        prev_balance: +sumBy(prev, (o) => o.net_amount).toFixed(2),
        period_net: +sumBy(inP, (o) => o.net_amount).toFixed(2),
        end_balance: +(sumBy(all.filter((o) => o.operation_date <= toD), (o) => o.net_amount) + sumBy(adj, (a) => a.amount)).toFixed(2),
        op_value: +sumBy(inP, (o) => o.operation_value).toFixed(2),
        fuel_value: +sumBy(inP, (o) => o.fuel_value).toFixed(2),
        tax_value: +sumBy(inP, (o) => o.tax_value).toFixed(2),
        advances: +sumBy(inP.filter((o) => o.operation_type === 'سلفة'), (o) => o.advance_amount).toFixed(2),
        adjustments: +sumBy(adj, (a) => a.amount).toFixed(2),
        later_payments: +sumBy(later, (o) => o.advance_amount).toFixed(2),
        later_payments_count: later.length,
        operations_count: inP.length,
      }
    })
}

function balanceAsOf(supplierId, date) {
  const d = date || '2999-12-31'
  const ops = table('operations').filter((o) => o.is_active !== false && o.supplier_id === supplierId && o.operation_date <= d)
  const adj = table('balance_adjustments').filter((a) => a.supplier_id === supplierId && a.adjustment_date <= d)
  return +(sumBy(ops, (o) => o.net_amount) + sumBy(adj, (a) => a.amount)).toFixed(2)
}

function extractOps(clientId) {
  return table('operations')
    .filter((o) => o.client_id === clientId && o.is_active !== false && ['تشغيل', 'مياه'].includes(o.operation_type))
    .map((o) => ({
      operation_date: o.operation_date, equipment_id: o.equipment_id, hours: o.hours, trip_count: o.trip_count,
      total_meters: o.total_meters, operation_value: o.operation_value, client_value: o.client_value,
      equipment_type: o.equipment?.type, extract_label: o.extract_label, pricing_type: o.equipment?.pricing_type,
      unit_price: o.unit_price, supplier_name: o.suppliers?.name, notes: o.notes,
    }))
}

function rpc(name, args = {}) {
  const a = args || {}
  if (name.startsWith('acc_')) { const out = accRpc(name, a, table); if (out !== undefined) return out }
  switch (name) {
    case 'supplier_period_report':
      return periodReport(a.p_from, a.p_to, a.p_supplier_ids)
    case 'supplier_balance_as_of':
      return balanceAsOf(a.p_supplier_id, a.p_date)
    case 'supplier_review_drift': {
      const reviews = table('supplier_balance_reviews')
      const seen = new Map()
      reviews.forEach((r) => { if (!seen.has(r.supplier_id)) seen.set(r.supplier_id, r) })
      return [...seen.entries()].map(([sid, r]) => {
        const s = table('suppliers').find((x) => x.id === sid) || {}
        const now = balanceAsOf(sid, r.as_of_date)
        return { supplier_id: sid, name: s.name, as_of_date: r.as_of_date, approved_balance: num(r.balance), current_balance: now, drift: +(now - num(r.balance)).toFixed(2) }
      })
    }
    case 'supplier_review_drift_details':
      return []
    case 'equipment_extra_bases':
      return []
    case 'operation_price_info':
      return { hourly_rate: 380, meter_price: 65, trip_price: 520 }
    case 'client_extract_operations':
      return extractOps(a.p_client_id)
    case 'client_extract_supplies':
      return table('supplies').filter((s) => s.client_id === a.p_client_id).map((s) => ({
        supply_date: s.supply_date, item_name: s.supply_items?.name, unit: s.supply_items?.unit,
        trip_count: s.trip_count, total_meters: s.total_meters, price: s.price, total_value: s.total_value,
      }))
    case 'count_extract_label_refs':
      return 0
    case 'treasury_summary':
      return table('money_accounts').map((acc) => {
        const mv = table('money_movements').filter((m) => m.account_id === acc.id)
        const inn = sumBy(mv.filter((m) => m.direction === 'in'), (m) => m.amount)
        const out = sumBy(mv.filter((m) => m.direction === 'out'), (m) => m.amount)
        return { account_id: acc.id, name: acc.name, kind: acc.kind, is_active: true, opening_balance: acc.opening_balance, total_in: inn, total_out: out, payments_out: 0, balance: num(acc.opening_balance) + inn - out }
      })
    case 'treasury_payments':
      return table('money_movements').map((m) => ({
        id: m.id, movement_date: m.movement_date, amount: m.amount, direction: m.direction,
        description: m.description, account_name: (table('money_accounts').find((x) => x.id === m.account_id) || {}).name,
      }))
    case 'fuel_stock_summary2': {
      const mv = table('fuel_stock_movements').filter((m) => m.is_active !== false)
      const st = table('fuel_tank_settings')[0] || {}
      const opening = num(st.opening_liters)
      const purchased = sumBy(mv.filter((m) => m.kind === 'purchase'), (m) => m.liters)
      const adjustments = sumBy(mv.filter((m) => m.kind === 'adjustment'), (m) => m.liters)
      const issued = sumBy(mv.filter((m) => m.kind === 'issue'), (m) => m.liters)
      const consumed = sumBy(
        table('operations').filter((o) => o.is_active !== false && o.operation_type === 'سولار' && (!st.opening_date || o.operation_date >= st.opening_date)),
        (o) => o.fuel_liters,
      )
      return {
        opening_liters: opening,
        opening_date: st.opening_date || null,
        purchased,
        adjustments,
        consumed,
        issued,
        balance: opening + purchased + adjustments - consumed - issued,
        capacity_liters: st.capacity_liters || 20000,
        low_alert_liters: st.low_stock_liters || 0,
      }
    }
    case 'fuel_stock_summary': {
      const mv = table('fuel_stock_movements').filter((m) => m.is_active !== false)
      const st = table('fuel_tank_settings')[0] || {}
      const opening = num(st.opening_liters)
      const purchased = sumBy(mv.filter((m) => m.kind === 'purchase'), (m) => m.liters)
      const adjustments = sumBy(mv.filter((m) => m.kind === 'adjustment'), (m) => m.liters)
      const consumed = sumBy(
        table('operations').filter((o) => o.is_active !== false && o.operation_type === 'سولار' && (!st.opening_date || o.operation_date >= st.opening_date)),
        (o) => o.fuel_liters,
      )
      return {
        opening_liters: opening,
        opening_date: st.opening_date || null,
        purchased,
        adjustments,
        consumed,
        balance: opening + purchased + adjustments - consumed,
        capacity_liters: st.capacity_liters || 20000,
        low_alert_liters: st.low_stock_liters || 0,
      }
    }
    case 'approve_supplier_balances':
      return null
    case 'approve_operation_request': {
      const r = table('operation_requests').find((x) => String(x.id) === String(a.p_id))
      if (!r || r.status !== 'pending') return { __error: 'تم البت في هذا الطلب مسبقًا' }
      r.status = 'approved'; r.decided_at = new Date().toISOString(); r.operation_id = 64200
      return null
    }
    case 'reject_operation_request': {
      const r = table('operation_requests').find((x) => String(x.id) === String(a.p_id))
      if (!r || r.status !== 'pending') return { __error: 'تم البت في هذا الطلب مسبقًا' }
      r.status = 'rejected'; r.decided_at = new Date().toISOString(); r.reject_reason = a.p_reason
      return null
    }
    case 'cancel_operation_request': {
      const r = table('operation_requests').find((x) => String(x.id) === String(a.p_id))
      if (!r || r.status !== 'pending') return { __error: 'لا يمكن إلغاء هذا الطلب' }
      r.status = 'cancelled'; r.decided_at = new Date().toISOString()
      return null
    }
    case 'mark_operation_requests_seen':
      table('operation_requests').forEach((x) => { if (['approved', 'rejected'].includes(x.status) && !x.user_seen_at) x.user_seen_at = new Date().toISOString() })
      return null
    case 'reset_supplier_reviews_after':
    case 'set_client_extract_mode':
    case 'set_equipment_extract_labels':
    case 'purge_master':
      return null
    default:
      return []
  }
}

const session = () => ({ user: { id: currentUserId(), email: 'demo@demo.local' }, access_token: 'demo' })

if (typeof window !== 'undefined') window.__demo = { store, rpc, shiftDays }

export const supabase = {
  from: (t) => makeQuery(t),
  // الدوال بترجع كائن زي الاستعلام (فيه range) عشان fetchAll تشتغل معاها زي السيرفر الحقيقي
  rpc: (n, a) => {
    const out = rpc(n, a)
    const error = out && out.__error ? { message: out.__error } : null
    const data = error ? null : out
    const q = {
      then: (res, rej) => Promise.resolve({ data, error }).then(res, rej),
      range: (f, t) => ({ then: (res, rej) => Promise.resolve({ data: Array.isArray(data) ? data.slice(f, t + 1) : data, error }).then(res, rej) }),
      select: () => q, eq: () => q, order: () => q, limit: () => q, single: () => q,
    }
    return q
  },
  auth: {
    getSession: async () => ({ data: { session: session() }, error: null }),
    getUser: async () => ({ data: { user: session().user }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithPassword: async () => ({ data: { session: session(), user: session().user }, error: null }),
    signOut: async () => ({ error: null }),
    signUp: async () => ({ data: { session: session() }, error: null }),
  },
  storage: {
    from: () => ({
      list: async () => ({ data: [], error: null }),
      upload: async () => ({ data: { path: 'demo.png' }, error: null }),
      remove: async () => ({ data: [], error: null }),
      createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }),
      download: async () => ({ data: null, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: '' } }),
    }),
  },
  channel: () => ({ on() { return this }, subscribe() { return this }, unsubscribe() {} }),
  removeChannel() {},
}
