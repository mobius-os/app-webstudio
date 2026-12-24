/* A focused project launcher: resume work first, with creation owned by Projects. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, WebsiteNetwork, Plus, Search } from '@openai/apps-sdk-ui/components/Icon'
import { makeLatestRequestGate } from './latest-request.js'

const LOCAL_TEMPLATE_ID = 'website'
const CSS = `
* { box-sizing: border-box; }
body { margin: 0; }
.wsx-root { min-height: 100%; color: var(--text); background: var(--bg); font-family: var(--font); }
.wsx-shell { width: min(820px, 100%); margin: 0 auto; padding: 24px clamp(16px, 4vw, 36px) max(28px, env(safe-area-inset-bottom)); }
.wsx-header { display: flex; align-items: center; gap: 16px; }
.wsx-logo { width: 56px; height: 56px; object-fit: contain; flex: 0 0 auto; }
.wsx-header h1 { margin: 0; font-size: 28px; font-weight: 650; letter-spacing: -.03em; }
.wsx-description { margin: 8px 0 0; max-width: 52ch; font-size: 14px; line-height: 1.5; color: var(--muted); }
/* Buttons use Möbius's card action size (the question block's Submit); a coarse pointer gets a 44px touch band. */
.wsx-primary, .wsx-secondary { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: fit-content; min-height: var(--card-action-height, 36px); padding: 0 var(--card-action-pad, 16px); border: 1px solid var(--btn-edge, color-mix(in srgb, var(--text) 12%, transparent)); border-radius: var(--card-action-radius, 9px); font: 600 var(--card-action-font, 14px)/1.2 var(--font); white-space: nowrap; cursor: pointer; }
.wsx-primary { min-width: var(--card-action-min-width, 104px); color: var(--text); background: var(--btn-fill, var(--surface-2)); }
@media (any-pointer: coarse) { .wsx-primary::after, .wsx-secondary::after { content: ''; position: absolute; inset: -5px 0; } }
.wsx-create { margin: 24px 0 28px; }
.wsx-section { border-top: 1px solid var(--border); padding-top: 12px; }
.wsx-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wsx-section-head h2 { margin: 0; font-size: 16px; font-weight: 600; }
.wsx-secondary { border-color: transparent; background: transparent; color: var(--muted); }
.wsx-search { display: flex; gap: 10px; align-items: center; min-height: 40px; padding: 0 12px; margin: 10px 0 12px; border: 1px solid var(--border); border-radius: 10px; color: var(--muted); background: var(--surface); }
.wsx-search input { width: 100%; min-width: 0; min-height: 38px; padding: 0; border: 0; outline: 0; background: transparent; color: var(--text); font: inherit; font-size: 14px; }
.wsx-search:focus-within { border-color: var(--focus-edge, color-mix(in srgb, var(--text) 40%, var(--border))); box-shadow: 0 0 0 1px var(--focus-edge, color-mix(in srgb, var(--text) 40%, var(--border))); }
.wsx-search input::placeholder { color: var(--muted); }
.wsx-list { display: grid; gap: 4px; }
.wsx-project { width: 100%; min-height: 60px; display: flex; align-items: center; gap: 12px; padding: 8px; border: 0; border-radius: 10px; color: var(--text); background: transparent; font: inherit; text-align: left; cursor: pointer; }
.wsx-project-icon { width: 36px; height: 36px; flex: 0 0 auto; display: grid; place-items: center; border: 1px solid color-mix(in srgb, var(--project-row-accent, var(--text)) 25%, var(--border)); border-radius: 10px; color: var(--project-row-accent, var(--text)); background: var(--surface); }
.wsx-project-copy { min-width: 0; flex: 1; display: grid; gap: 4px; }
.wsx-project-copy strong { font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wsx-project-copy small { font-size: 12px; color: var(--muted); }
.wsx-project > svg { color: var(--muted); flex-shrink: 0; }
.wsx-empty { padding: 28px 8px; color: var(--muted); font-size: 14px; line-height: 1.5; }
.wsx-empty p { margin: 0 0 8px; }
.wsx-error { color: var(--danger-text, var(--danger)); font-size: 14px; line-height: 1.5; }
.wsx-error p { margin: 8px 0; }
.wsx-footer { margin: 20px 0 0 -16px; }
.wsx-primary:focus-visible, .wsx-secondary:focus-visible, .wsx-project:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.wsx-footer .wsx-secondary:focus-visible { outline-offset: -2px; }
.wsx-root button:disabled { cursor: default; opacity: .55; }
@media (hover: hover) {
  .wsx-primary:hover:not(:disabled) { background: var(--btn-fill-hover, color-mix(in srgb, var(--surface-2) 88%, var(--text))); }
  .wsx-secondary:hover:not(:disabled) { color: var(--text); background: var(--hover-wash, color-mix(in srgb, var(--text) 6%, transparent)); }
  .wsx-project:hover { background: var(--surface); }
}
.wsx-root ::selection { color: var(--text); background: var(--accent-dim, var(--surface)); }
@media (max-width: 520px) {
  .wsx-shell { padding-top: 20px; }
  .wsx-header { align-items: flex-start; gap: 12px; }
  .wsx-logo { width: 48px; height: 48px; }
  .wsx-header h1 { font-size: 25px; }
}
`

export function projectTimestamp(value) {
  if (!value) return NaN
  // API timestamps without a timezone are UTC, not the viewer's local time.
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`
  return Date.parse(normalized)
}

export function projectDate(value, now = Date.now()) {
  const timestamp = projectTimestamp(value)
  if (!Number.isFinite(timestamp)) return ''
  const elapsed = now - timestamp
  const distance = Math.abs(elapsed)
  if (distance >= 7 * 86_400_000) return new Date(timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  if (distance < 60_000) return 'Just now'
  const [unit, length] = distance < 3_600_000 ? ['minute', 60_000]
    : distance < 86_400_000 ? ['hour', 3_600_000] : ['day', 86_400_000]
  return new Intl.RelativeTimeFormat('en', { numeric: 'always' }).format(-Math.sign(elapsed) * Math.floor(distance / length), unit)
}

export default function App({ appId }) {
  const projectApi = window.mobius?.projects
  const [projects, setProjects] = useState([])
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const refreshGate = useRef(null)
  if (!refreshGate.current) refreshGate.current = makeLatestRequestGate()

  const refresh = useCallback(async () => {
    const requestId = refreshGate.current.begin()
    if (!projectApi?.templates) { setLoadError('Projects support is unavailable. Check your Möbius installation.'); setLoading(false); return }
    setLoading(true)
    setLoadError('')
    try {
      const [rows, types] = await Promise.all([
        projectApi.list(),
        projectApi.templates(),
      ])
      if (!refreshGate.current.isCurrent(requestId)) return
      const websites = rows.filter(row => row.template?.id === LOCAL_TEMPLATE_ID)
      setProjects(websites)
      setTemplates(types)
      window.mobius?.signal?.('app_ready', { item_count: websites.length })
    } catch (cause) {
      if (!refreshGate.current.isCurrent(requestId)) return
      setLoadError(window.mobius?.online === false
        ? 'Web Studio needs a connection to load Projects. It will retry when you reconnect.'
        : (cause?.message || 'Could not load your projects. Try again.'))
    } finally {
      if (refreshGate.current.isCurrent(requestId)) setLoading(false)
    }
  }, [projectApi])
  useEffect(() => {
    void refresh()
    let initial = true
    const detach = window.mobius?.onOnlineChange?.((online) => {
      if (initial) { initial = false; return }
      if (online) void refresh()
    })
    return () => { if (typeof detach === 'function') detach() }
  }, [refresh])

  async function createProject() {
    const template = templates.find(row => row.id === LOCAL_TEMPLATE_ID)
    if (!template || creating) return
    setCreating(true); setError('')
    try {
      await projectApi.create({ templateId: template.key, name: 'Untitled website' })
      window.mobius?.signal?.('item_created', { type: 'website' })
    } catch (cause) { setError(cause?.message || 'Could not create your website. Try again.') }
    finally { setCreating(false) }
  }
  async function openProject(id) {
    setError('')
    try { await projectApi.open(id) }
    catch (cause) { setError(cause?.message || 'Could not open this project. Try again.') }
  }
  async function browse() {
    setError('')
    try { await projectApi.browse() }
    catch (cause) { setError(cause?.message || 'Could not open Projects. Try again.') }
  }
  const rows = useMemo(() => [...projects].sort((a, b) => (projectTimestamp(b.updated_at) || 0) - (projectTimestamp(a.updated_at) || 0))
    .filter(row => row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())), [projects, search])
  const canCreate = templates.some(row => row.id === LOCAL_TEMPLATE_ID)
  return (
    <main className="wsx-root">
      <style>{CSS}</style>
      <div className="wsx-shell">
        <header className="wsx-header">
          <img className="wsx-logo" src={`/api/apps/${appId}/icon`} alt="" />
          <div><h1>Web Studio</h1><p className="wsx-description">Build a website with project chats, source files and a live preview.</p></div>
        </header>
        <div className="wsx-create">
          <button type="button" className="wsx-primary" disabled={creating || !canCreate} onClick={() => void createProject()}><Plus width={18} height={18} aria-hidden="true" />{creating ? 'Creating…' : 'New website'}</button>
          {!loading && !loadError && !canCreate && <p className="wsx-error" role="alert">This project type is unavailable. Check the app installation.</p>}
        </div>
        {error && <p className="wsx-error" role="alert">{error}</p>}
        <section className="wsx-section" aria-labelledby="wsx-projects-title">
          <header className="wsx-section-head"><h2 id="wsx-projects-title">Your projects</h2></header>
          {loadError && <div className="wsx-error" role="alert"><p>{loadError}</p><button type="button" className="wsx-secondary" onClick={() => void refresh()}>Try again</button></div>}
          {projects.length > 0 && <label className="wsx-search"><Search width={18} height={18} aria-hidden="true" /><input type="search" aria-label="Find a website" placeholder="Find a website" value={search} onChange={event => setSearch(event.target.value)} /></label>}
          {loading && projects.length === 0 ? <p className="wsx-empty" role="status">Loading your websites…</p>
            : !loadError && projects.length === 0 ? <div className="wsx-empty"><p>Your website projects will appear here.</p><p>Start one above, then use its chat to describe what you want to make.</p></div>
            : rows.length === 0 && projects.length > 0 ? <div className="wsx-empty"><p>No websites match “{search}”.</p><button className="wsx-secondary" onClick={() => setSearch('')}>Clear search</button></div>
            : <div className="wsx-list">{rows.map(project => {
              const date = projectDate(project.updated_at)
              return <button type="button" className="wsx-project" key={project.id} onClick={() => void openProject(project.id)}>
                <span className="wsx-project-icon" aria-hidden="true" style={{ '--project-row-accent': /^#[0-9a-f]{6}$/i.test(project.color || '') ? project.color : 'var(--text)' }}><WebsiteNetwork width={18} height={18} /></span>
                <span className="wsx-project-copy"><strong>{project.name}</strong><small>Website{date && ` · ${date}`}</small></span>
                <ChevronRight width={16} height={16} aria-hidden="true" />
              </button>
            })}</div>}
        </section>
        <footer className="wsx-footer"><button type="button" className="wsx-secondary" onClick={() => void browse()}>All projects <ChevronRight width={14} height={14} aria-hidden="true" /></button></footer>
      </div>
    </main>
  )
}
