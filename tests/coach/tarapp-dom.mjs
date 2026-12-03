// Tarapp (public/sportagenda) in jsdom laden, zonder browser, voor de regressietests.
// - De scripts uit index.html worden inline gezet (zoals de browser ze als gewone scripts draait).
// - import() wordt opgevangen: de test ziet welke modules geladen zouden worden, er wordt niets geladen.
// - Datum en tijd staan vast, zodat het complimentje van de dag voorspelbaar is.
import { JSDOM } from 'jsdom'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const DIR = new URL('../../public/sportagenda/', import.meta.url).pathname

/**
 * @param {object} opt
 * @param {Record<string,string>} [opt.ls] localStorage vooraf (waarden als tekst)
 * @param {string} [opt.nu] vaste "nu" (ISO, lokale tijd)
 * @param {boolean} [opt.ingelogd] account-sessie zetten (standaard ja: Tarapp opent pas na inloggen)
 * @param {Function} [opt.echteModules] laad import() echt (coach/…), met deze nep-fetch voor het netwerk.
 *   De modules draaien in Node; localStorage, document en addEventListener wijzen dan naar dit venster.
 */
export function laadTarapp({ ls = {}, nu = '2026-12-03T09:30:00', ingelogd = true, echteModules = null } = {}) {
  const html0 = fs.readFileSync(DIR + 'index.html', 'utf8')
  const srcs = [...html0.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1])
  const scripts = srcs.map((f) => fs.readFileSync(DIR + f, 'utf8').replace(/\bimport\(/g, '__imp('))
  const vast = new Date(nu).getTime()
  const seed = { ...ls }
  if (ingelogd) seed['tarapp.account'] = JSON.stringify({ sessie: 'x'.repeat(43), exp: vast + 100 * 86400e3, email: 'test@example.com' })
  const prelude = `
    (() => {
      const VAST = ${vast}
      const Echt = Date
      class NepDate extends Echt {
        constructor(...a) { if (a.length) super(...a); else super(VAST) }
        static now() { return VAST }
      }
      window.Date = NepDate
    })()
    window.__imports = []
    window.__imp = (p) => { __imports.push(p); return window.__echtImport ? window.__echtImport(p) : new Promise(() => {}) }
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
    HTMLDialogElement.prototype.showModal ||= function () { this.open = true }
    HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new Event('close')) }
    window.scrollTo = () => {}
    for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(k, v)
  `
  const html = html0
    .replace(/<script src="[^"]+"><\/script>/g, '')
    .replace('</body>', [prelude, ...scripts].map((s) => `<script>${s.replace(/<\/script>/gi, '<\\/script>')}</script>`).join('\n') + '</body>')
  const fouten = []
  const dom = new JSDOM(html, {
    url: 'https://oscardillewaard-ai.github.io/Tezt/sportagenda/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      w.addEventListener('error', (e) => fouten.push(String(e.message || e.error)))
      if (echteModules) {
        globalThis.localStorage = w.localStorage
        globalThis.document = w.document
        globalThis.addEventListener = w.addEventListener.bind(w)
        globalThis.fetch = echteModules
        w.__echtImport = (p) => import(new URL(p, pathToFileURL(DIR)).href)
      }
    },
  })
  const w = dom.window
  return {
    dom,
    w,
    fouten,
    /** Code uitvoeren in de pagina (ziet ook de const's van app.js). */
    run: (code) => w.eval(code),
    view: () => w.document.getElementById('view').innerHTML,
    sheet: () => w.document.getElementById('sheet'),
    imports: () => [...w.__imports],
    ls: () => Object.fromEntries(Object.keys(w.localStorage).map((k) => [k, w.localStorage.getItem(k)])),
    sluit: () => w.close(),
  }
}

export const wacht = (ms) => new Promise((r) => setTimeout(r, ms))
