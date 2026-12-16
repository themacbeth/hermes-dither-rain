import { PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA, host } from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// Dither + Rain: shows one static page (served by the plugin's API) in a sandboxed frame.
// The page cannot store anything itself, so it posts its state up and Desktop keeps it through the plugin API.
const ID = 'dither-rain'
const PATH = '/dither-rain'
let rest = null

const NOT_MOUNTED = 'The Dither + Rain API is not mounted yet. Quit Hermes Desktop completely and relaunch it once after enabling the plugin.'

function message(e) {
  const m = e && e.message ? String(e.message) : String(e)
  return /404|not found/i.test(m) ? NOT_MOUNTED : m
}

// the saved state goes into the page as plain data (a <meta> tag, URL-encoded) before the page's own scripts run
function withState(html, state) {
  if (!state) return html
  const tag = '<meta name="dr-init" content="' + encodeURIComponent(JSON.stringify(state)) + '">'
  const m = /<head[^>]*>/i.exec(html)
  return m ? html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length) : tag + html
}

function Page() {
  const [doc, setDoc] = useState('')
  const [err, setErr] = useState('')
  const [tries, setTries] = useState(0)
  const frame = useRef(null)
  const pending = useRef(null)
  const timer = useRef(0)

  const flush = () => {
    clearTimeout(timer.current)
    const st = pending.current
    pending.current = null
    if (st && rest) rest('/state', { method: 'POST', body: { state: st } }).catch(() => {})
  }

  useEffect(() => {
    let alive = true
    if (!rest) {
      setErr(NOT_MOUNTED)
      return undefined
    }
    Promise.all([rest('/page'), rest('/state').catch(() => ({ state: null }))])
      .then(([p, s]) => {
        if (!alive) return
        if (!p || !p.html) return setErr('The page came back empty.')
        setErr('')
        setDoc(withState(p.html, s && s.state))
      })
      .catch(e => alive && setErr(message(e)))
    return () => {
      alive = false
    }
  }, [tries])

  useEffect(() => {
    const onMessage = ev => {
      if (!frame.current || ev.source !== frame.current.contentWindow) return
      const d = ev.data
      if (!d || d.dr !== 'state' || !d.state || typeof d.state !== 'object') return
      pending.current = d.state
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, 600)
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      flush()
    }
  }, [])

  if (err) {
    return jsxs('div', {
      className: 'grid h-full place-items-center p-6 text-center',
      children: jsxs('div', {
        className: 'grid max-w-md gap-3',
        children: [
          jsx('div', { className: 'rounded-md border border-red-500/30 bg-red-500/10 p-3 text-[0.8125rem] text-red-300', children: err }),
          jsx('div', { children: jsx('button', { type: 'button', onClick: () => setTries(n => n + 1), className: 'rounded-md border border-(--ui-stroke-secondary) px-3 py-2 text-[0.8125rem] text-(--ui-text-secondary) hover:bg-(--ui-bg-tertiary)', children: 'Try again' }) })
        ]
      })
    })
  }
  if (!doc) return jsx('div', { className: 'grid h-full place-items-center text-[0.875rem] text-(--ui-text-tertiary)', children: 'Loading Dither + Rain\u2026' })

  // No allow-same-origin: the page runs as an isolated origin and cannot reach Hermes Desktop's storage or APIs.
  return jsx('iframe', {
    ref: frame,
    title: 'Dither + Rain',
    srcDoc: doc,
    className: 'h-full w-full border-0 bg-black',
    sandbox: 'allow-scripts allow-downloads allow-modals'
  })
}

export default {
  id: ID,
  name: 'Dither + Rain',
  description: 'Drop in a picture, make a looping dithered GIF with rain.',
  register(ctx) {
    rest = ctx.rest
    ctx.register({ id: 'route', area: ROUTES_AREA, data: { path: PATH }, render: () => jsx(Page, {}) })
    ctx.register({ id: 'nav', area: SIDEBAR_NAV_AREA, order: 59, data: { codicon: 'file-media', label: 'Dither', path: PATH } })
    ctx.register({
      id: 'palette-open',
      area: PALETTE_AREA,
      data: { id: 'dither-rain.open', label: 'Open Dither + Rain', keywords: ['dither', 'rain', 'gif', 'pixel', 'loop'], run: () => host.navigate(PATH) }
    })
  }
}
