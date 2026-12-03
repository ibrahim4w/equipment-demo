import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabaseClient'

/**
 * معدات بتشتغل بطريقتين (باليومية وبالمتر): عشان نعرض جنب اسم المعدة في أي سجل/كشف/مراجعة العملية دي كانت
 * «باليومية» ولا «بالمتر». ده عرض بس — مالوش أي تأثير على الحسابات.
 *  - «باليومية» = عملية بعدد ساعات، و«بالمتر» = عملية بنقلات × تكعيب.
 *  - العلامة بتظهر بس للمعدة اللي ليها الحسابين (أو لعملية متسجلة بطريقة مش الأساسية للمعدة)، والباقي مابيتغيّرش.
 */
let cache = null

export function resetBasisInfo() {
  cache = null
}

export function loadBasisInfo() {
  if (!cache) {
    cache = (async () => {
      try {
        const [eqRes, basesRes] = await Promise.all([
          supabase.from('equipment').select('id, pricing_type'),
          supabase.rpc('equipment_extra_bases'),
        ])
        if (eqRes.error || basesRes.error) throw eqRes.error || basesRes.error
        const bases = new Map()
        ;(basesRes.data || []).forEach((b) => {
          if (!bases.has(b.equipment_id)) bases.set(b.equipment_id, new Set())
          bases.get(b.equipment_id).add(b.basis)
        })
        const info = new Map()
        ;(eqRes.data || []).forEach((e) => {
          const set = bases.get(e.id) || new Set()
          // ليها حسابين: معدة بالساعة + سعر متر، أو معدة بالمتر + سعر يومية
          const dual = (e.pricing_type === 'hourly' && set.has('meter')) || (e.pricing_type === 'per_meter' && set.has('day'))
          info.set(e.id, { type: e.pricing_type, dual })
        })
        return info
      } catch {
        cache = null // نحاول تاني المرة الجاية
        return new Map()
      }
    })()
  }
  return cache
}

export function useBasisInfo() {
  const [info, setInfo] = useState(null)
  useEffect(() => {
    let alive = true
    loadBasisInfo().then((i) => alive && setInfo(i))
    return () => {
      alive = false
    }
  }, [])
  return info
}

// 'بالمتر' | 'باليومية' | null
export function opBasisLabel(op, info) {
  if (!info || !op || (op.operation_type != null && op.operation_type !== 'تشغيل') || op.equipment_id == null) return null
  const e = info.get(op.equipment_id)
  if (!e) return null
  const meterShape = op.trip_count != null
  const hoursShape = !meterShape && op.hours != null
  if (!meterShape && !hoursShape) return null
  const altShaped = (e.type === 'hourly' && meterShape) || (e.type === 'per_meter' && hoursShape)
  return e.dual || altShaped ? (meterShape ? 'بالمتر' : 'باليومية') : null
}
