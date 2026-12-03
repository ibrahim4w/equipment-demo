// وضع التجربة: «entries» = كل تسجيل بيطلّع قيد محاسبي حقيقي (الطريقة الجديدة)، «old» = التسجيل القديم من غير قيود.
// القواعد دي افتراضات للتجربة بس. المحاسب يغيّرها من صفحة «دليل المحاسب» وبعدين القيود بتتعمل بيها.
export const getMode = () => { try { return localStorage.getItem('demoMode') === 'old' ? 'old' : 'entries' } catch { return 'entries' } }
export const setMode = (m) => { try { localStorage.setItem('demoMode', m) } catch { /* ignore */ } }
export const DEFAULT_RULES = { withholding: true, fuelValuation: 'avg', revenueOnOperation: true }
export const getRules = () => { try { return { ...DEFAULT_RULES, ...(JSON.parse(localStorage.getItem('demoRules') || '{}')) } } catch { return { ...DEFAULT_RULES } } }
export const setRules = (r) => { try { localStorage.setItem('demoRules', JSON.stringify({ ...getRules(), ...r })) } catch { /* ignore */ } }
