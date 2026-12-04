// يبني الديمو من app/ ويحط الناتج في فولدر demo/ (عشان تشوفه على جهازك بـ npm run dev)
// جيت هب مش محتاج الملف ده — هو بيبني بنفسه وقت النشر.
import { execSync } from 'node:child_process'
import { cp, rm } from 'node:fs/promises'

const run = (cmd) => execSync(cmd, { stdio: 'inherit' })

console.log('١) تنزيل مكتبات app/ (أول مرة بس بتاخد وقت)…')
run('npm --prefix app install')
console.log('٢) بناء الديمو…')
run('npm --prefix app run build')
console.log('٣) نقل الناتج لفولدر demo/…')
await rm('demo', { recursive: true, force: true })
await cp('app/dist', 'demo', { recursive: true })
console.log('')
console.log('تمام. شغّل: npm run dev  وبعدين افتح http://localhost:3000/demo/')
