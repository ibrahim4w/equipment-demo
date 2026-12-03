import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

// قايمة المواقع (إعمار، سوديك، أوره، الجمعية...) لفلتر «الموقع» — بترجع [{value, label}]
export function useSiteOptions() {
  const [options, setOptions] = useState([])
  useEffect(() => {
    let cancelled = false
    supabase
      .from('sites')
      .select('id, name, status')
      .order('id')
      .then(({ data }) => {
        if (cancelled) return
        setOptions((data || []).filter((s) => s.status !== 'محذوف').map((s) => ({ value: s.id, label: s.name })))
      })
    return () => {
      cancelled = true
    }
  }, [])
  return options
}
