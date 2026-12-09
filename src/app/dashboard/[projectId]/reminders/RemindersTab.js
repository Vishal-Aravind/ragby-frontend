'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { BellRing, Plus, Trash2, Pencil, Check, Send, Upload, History, X, AlertTriangle, Loader2 } from 'lucide-react'
import { confirmDialog } from '@/components/confirmDialog'
import { perMessageInr, formatInr } from '@/lib/whatsapp-pricing'

const VIEWS = [
  { key: 'all', label: 'All' },
  { key: 'month', label: 'To pay this month' },
  { key: 'due', label: 'Due this week' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'renewals', label: 'Renewals (30 days)' },
]

const EVENT_LABELS = {
  reminder_sent: 'Reminder sent',
  book_link_sent: 'Booking link sent',
  booked: 'Visit booked',
  service_done: 'Service done',
  renewal_link_sent: 'Renewal link sent',
  renewed: 'Renewed',
  opted_out: 'Turned off reminders',
  handoff: 'Asked to talk to you',
  expired: 'Plan expired',
  declined: 'Said "Not now"',
  winback_sent: 'Follow-up sent',
  packs_offered: 'Shown plan options',
}

const WINBACK_CHOICES = [
  ['', "Don't follow up"], ['15', 'After 15 days'], ['30', 'After 1 month'],
  ['60', 'After 2 months'], ['90', 'After 3 months'], ['180', 'After 6 months'],
]
// An approved template's buttons are fixed, so each "Not now" / "Stop"
// combination is its own template. Mirrors template_library.reminder_template.
function reminderTemplate(kind, notNow, stop) {
  if (kind === 'service') return stop ? 'service_due_reminder' : 'service_due_basic'
  if (kind === 'comeback') return stop ? 'plan_comeback' : 'plan_comeback_basic'
  if (notNow) return stop ? 'plan_renewal_reminder' : 'plan_renewal_notnow'
  return stop ? 'amc_renewal_reminder' : 'plan_renewal_basic'
}
function templatesFor(p, s) {
  return [
    p.service_interval_days && reminderTemplate('service', false, s.stop),
    p.contract_days && reminderTemplate('renewal', s.not_now, s.stop),
    p.contract_days && p.winback_days && reminderTemplate('comeback', false, s.stop),
  ].filter(Boolean)
}

// Months are what merchants think in; the backend stores days.
const monthsToDays = (m) => (m % 12 === 0 ? (m / 12) * 365 : m * 30)
function daysLabel(d) {
  if (!d) return null
  if (d % 365 === 0) return `${d / 365} year${d === 365 ? '' : 's'}`
  if (d % 30 === 0) return `${d / 30} month${d === 30 ? '' : 's'}`
  return `${d} days`
}
function daysToMonths(d) {
  if (!d) return ''
  if (d % 365 === 0) return String((d / 365) * 12)
  return String(Math.round(d / 30))
}
const money = (v) => (v == null || v === '' ? '' : `₹${Number(v).toLocaleString('en-IN')}`)
function niceDate(s) {
  if (!s) return '-'
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`)
  return isNaN(d) ? '-' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
function daysFromToday(s) {
  if (!s) return null
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.round((new Date(`${String(s).slice(0, 10)}T00:00:00`) - t) / 86400000)
}
const offsetsText = (arr) => (arr || []).join(', ')
const parseOffsets = (s) => String(s || '').split(/[,\s]+/).map(x => parseInt(x, 10)).filter(n => !isNaN(n))

// DD/MM/YYYY or DD-MM-YYYY (how Indian Excel sheets usually look) -> ISO.
function toIsoDate(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3]
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  return s
}

function parseCsv(text) {
  const rows = []
  let row = [], field = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(c => c.trim())) rows.push(row)
      row = []
    } else field += ch
  }
  row.push(field)
  if (row.some(c => c.trim())) rows.push(row)
  return rows
}

const HEADER_ALIASES = {
  name: ['name', 'customer', 'customer name'],
  phone: ['phone', 'mobile', 'number', 'phone number', 'whatsapp'],
  item: ['item', 'product', 'machine', 'model', 'site'],
  start_date: ['start_date', 'start date', 'amc start', 'contract start', 'installed', 'install date'],
  last_service_date: ['last_service_date', 'last service', 'last service date', 'serviced on'],
}
function csvToRows(text) {
  const grid = parseCsv(text)
  if (grid.length < 2) return []
  const header = grid[0].map(h => h.trim().toLowerCase())
  const col = {}
  for (const [key, names] of Object.entries(HEADER_ALIASES)) {
    const idx = header.findIndex(h => names.includes(h))
    if (idx >= 0) col[key] = idx
  }
  return grid.slice(1).map(r => ({
    name: col.name != null ? r[col.name]?.trim() : '',
    phone: col.phone != null ? r[col.phone]?.trim() : '',
    item: col.item != null ? r[col.item]?.trim() : '',
    start_date: col.start_date != null ? toIsoDate(r[col.start_date]) : '',
    last_service_date: col.last_service_date != null ? toIsoDate(r[col.last_service_date]) : '',
  }))
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/reminders/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || data.error || 'Something went wrong. Please try again.')
  return data
}

// Most reminders in a cycle are sent (customers rarely book before the first
// nudge), so this counts every offset - an upper estimate, utility rate.
function yearlyReminderCost(p) {
  const services = p.service_interval_days ? (365 / p.service_interval_days) * (p.service_offsets?.length || 0) : 0
  const renewals = p.contract_days ? (365 / p.contract_days) * (p.renewal_offsets?.length || 0) : 0
  return (services + renewals) * perMessageInr('UTILITY')
}

const EMPTY_PLAN = { name: '', serviceMonths: '3', contractMonths: '12', renewal_price: '', appointment_service_id: '', service_offsets: '7, 1, -3', renewal_offsets: '30, 7, 1, -3', switch_plan_ids: [], winback_days: '' }
const EMPTY_CUSTOMER = { customer_name: '', customer_phone: '', item_note: '', plan_id: '', start_date: '', last_service_date: '', next_service_date: '', contract_end_date: '', notes: '' }

export default function RemindersTab({ project }) {
  const projectId = project?.id || project
  const canManagePlans = project?.myRole === 'owner' || project?.myRole === 'admin'

  const [plans, setPlans] = useState([])
  const [customers, setCustomers] = useState([])
  const [summary, setSummary] = useState(null)
  const [services, setServices] = useState([])
  const [templateStatus, setTemplateStatus] = useState(null) // null = unknown
  const [settings, setSettings] = useState({ not_now: false, stop: false, sorry_message: '' })
  // The monthly "who has to pay" phone alert opens ?view=month.
  const [view, setView] = useState(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'month' ? 'month' : 'all'))
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [planForm, setPlanForm] = useState(null) // {…fields, id?}
  const [customerForm, setCustomerForm] = useState(null)
  const [importing, setImporting] = useState(null) // {plan_id, rows, result}
  const [busy, setBusy] = useState(null)
  const [historyFor, setHistoryFor] = useState(null)
  const [history, setHistory] = useState([])

  const planById = useMemo(() => Object.fromEntries(plans.map(p => [p.id, p])), [plans])

  const loadAll = async (v = view) => {
    try {
      const [p, c, s] = await Promise.all([
        api(`plans?project_id=${projectId}`),
        api(`customers?project_id=${projectId}&view=${v}`),
        api(`summary?project_id=${projectId}`),
      ])
      setPlans(p); setCustomers(c); setSummary(s); setLoadError(null)
    } catch (e) {
      setLoadError(e.message)
    }
    setLoading(false)
  }

  const saveSettings = async (next) => {
    const prev = settings
    setSettings(next)
    try {
      setSettings(await api('settings', { method: 'PUT', body: { project_id: projectId, ...next } }))
      toast.success('Saved')
    } catch (e) { setSettings(prev); toast.error(e.message) }
  }

  useEffect(() => {
    loadAll()
    api(`settings?project_id=${projectId}`).then(setSettings).catch(() => {})
    fetch(`/api/appointment-services?project_id=${projectId}`)
      .then(r => (r.ok ? r.json() : []))
      .then(d => setServices(Array.isArray(d) ? d.filter(s => s.is_active !== false) : []))
      .catch(() => {})
    fetch(`/api/template-library/sync/${projectId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d) return
        const status = {}
        for (const t of d.templates || []) status[t.name] = t.status
        setTemplateStatus(status)
      })
      .catch(() => {})
  }, [projectId])

  const changeView = (v) => { setView(v); loadAll(v) }

  const shown = customers.filter(c => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return [c.customer_name, c.customer_phone, c.item_note].some(x => (x || '').toLowerCase().includes(q))
  })

  // ── Plans ──────────────────────────────────────────
  const editPlan = (p) => setPlanForm({
    id: p.id, name: p.name,
    serviceMonths: daysToMonths(p.service_interval_days),
    contractMonths: daysToMonths(p.contract_days),
    renewal_price: p.renewal_price ?? '',
    appointment_service_id: p.appointment_service_id || '',
    service_offsets: offsetsText(p.service_offsets),
    renewal_offsets: offsetsText(p.renewal_offsets),
    switch_plan_ids: p.switch_plan_ids || [],
    winback_days: p.winback_days ? String(p.winback_days) : '',
  })

  const savePlan = async () => {
    const f = planForm
    const serviceMonths = parseInt(f.serviceMonths, 10)
    const contractMonths = parseInt(f.contractMonths, 10)
    const body = {
      project_id: projectId,
      name: f.name.trim(),
      service_interval_days: serviceMonths > 0 ? monthsToDays(serviceMonths) : null,
      contract_days: contractMonths > 0 ? monthsToDays(contractMonths) : null,
      renewal_price: f.renewal_price === '' ? null : Number(f.renewal_price),
      appointment_service_id: f.appointment_service_id || null,
      service_offsets: parseOffsets(f.service_offsets),
      renewal_offsets: parseOffsets(f.renewal_offsets),
      switch_plan_ids: contractMonths > 0 ? f.switch_plan_ids : [],
      winback_days: contractMonths > 0 && f.winback_days ? Number(f.winback_days) : null,
    }
    if (!body.name) return toast.error('Give the plan a name.')
    if (!body.service_interval_days && !body.contract_days) return toast.error('Set how often it renews, a service interval, or both.')
    setBusy('plan')
    try {
      await api(f.id ? `plans/${f.id}` : 'plans', { method: f.id ? 'PUT' : 'POST', body })
      toast.success(f.id ? 'Plan updated' : 'Plan created')
      setPlanForm(null)
      loadAll()
    } catch (e) { toast.error(e.message) }
    setBusy(null)
  }

  const deletePlan = async (p) => {
    if (!(await confirmDialog({ title: `Delete "${p.name}"?`, description: 'If customers are on this plan it is switched off instead, so their history is kept.', confirmText: 'Delete' }))) return
    try {
      const r = await api(`plans/${p.id}?project_id=${projectId}`, { method: 'DELETE' })
      toast.success(r.status === 'deactivated' ? 'Plan switched off (it has customers)' : 'Plan deleted')
      loadAll()
    } catch (e) { toast.error(e.message) }
  }

  // ── Customers ──────────────────────────────────────
  const editCustomer = (c) => setCustomerForm({
    id: c.id, customer_name: c.customer_name || '', customer_phone: c.customer_phone || '',
    item_note: c.item_note || '', plan_id: c.plan_id, start_date: (c.start_date || '').slice(0, 10),
    last_service_date: (c.last_service_date || '').slice(0, 10),
    next_service_date: (c.next_service_date || '').slice(0, 10),
    contract_end_date: (c.contract_end_date || '').slice(0, 10), notes: c.notes || '',
  })

  const saveCustomer = async () => {
    const f = customerForm
    if (!f.plan_id) return toast.error('Choose a plan.')
    if (!f.customer_phone.trim()) return toast.error('Enter a WhatsApp number.')
    setBusy('customer')
    try {
      const body = { ...f, project_id: projectId }
      delete body.id
      await api(f.id ? `customers/${f.id}` : 'customers', { method: f.id ? 'PUT' : 'POST', body })
      toast.success(f.id ? 'Customer updated' : 'Customer added')
      setCustomerForm(null)
      loadAll()
    } catch (e) { toast.error(e.message) }
    setBusy(null)
  }

  const rowAction = async (c, action) => {
    setBusy(`${action}:${c.id}`)
    try {
      if (action === 'done') {
        const r = await api(`customers/${c.id}/service-done`, { method: 'POST', body: { project_id: projectId } })
        toast.success(r.next_service_date ? `Marked done. Next service ${niceDate(r.next_service_date)}` : 'Marked done')
      } else if (action === 'send') {
        const r = await api(`customers/${c.id}/send-now`, { method: 'POST', body: { project_id: projectId } })
        toast.success(r.type === 'renewal' ? 'Renewal reminder sent' : 'Service reminder sent')
      } else if (action === 'delete') {
        if (!(await confirmDialog({ title: 'Remove this customer?', description: 'Their reminder history is deleted too.', confirmText: 'Remove' }))) { setBusy(null); return }
        await api(`customers/${c.id}`, { method: 'DELETE' })
        toast.success('Customer removed')
      }
      loadAll()
    } catch (e) { toast.error(e.message) }
    setBusy(null)
  }

  const toggleHistory = async (c) => {
    if (historyFor === c.id) { setHistoryFor(null); return }
    setHistoryFor(c.id); setHistory([])
    try { setHistory(await api(`customers/${c.id}/history`)) } catch (e) { toast.error(e.message) }
  }

  // ── Import ─────────────────────────────────────────
  const onFile = async (file) => {
    if (!file) return
    const rows = csvToRows(await file.text())
    if (!rows.length) return toast.error('No rows found. The first line must be the column names.')
    setImporting(prev => ({ ...prev, rows, result: null }))
  }

  const runImport = async () => {
    if (!importing?.plan_id) return toast.error('Choose a plan for these customers.')
    setBusy('import')
    try {
      const result = await api('customers/import', { method: 'POST', body: { project_id: projectId, plan_id: importing.plan_id, rows: importing.rows } })
      setImporting(prev => ({ ...prev, result }))
      toast.success(`${result.added} customer${result.added === 1 ? '' : 's'} added`)
      loadAll()
    } catch (e) { toast.error(e.message) }
    setBusy(null)
  }

  const neededTemplates = [...new Set(plans.filter(p => p.is_active).flatMap(p => templatesFor(p, settings)))]
  const missingTemplates = templateStatus ? neededTemplates.filter(n => !templateStatus[n]) : []
  const pendingTemplates = templateStatus ? neededTemplates.filter(n => templateStatus[n] && templateStatus[n] !== 'APPROVED') : []

  const addTemplates = async () => {
    setBusy('templates')
    let failed = null
    for (const name of missingTemplates) {
      const res = await fetch('/api/template-library/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, template_id: name }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok || data.status === 'exists') setTemplateStatus(s => ({ ...s, [name]: s?.[name] || 'PENDING' }))
      else failed = data.error === 'WhatsApp not connected' ? 'Connect WhatsApp in Integrations first.' : (data.error || 'Could not add the messages. Try again.')
    }
    if (failed) toast.error(failed)
    else toast.success('Sent to WhatsApp for approval. Usually approved within minutes to a few hours.')
    setBusy(null)
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading reminders...</div>

  const input = 'w-full border rounded-lg px-3 py-2 text-sm bg-white'
  const activePlans = plans.filter(p => p.is_active)

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-6xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2"><BellRing size={18} /> Reminders</h2>
          <p className="text-sm text-muted-foreground">Memberships, plans and service visits, reminded on WhatsApp automatically. Customers renew, pay or book right from the message.</p>
        </div>
      </div>

      {loadError && <div className="border border-red-200 bg-red-50 text-red-700 text-sm rounded-lg p-3">{loadError}</div>}

      {(missingTemplates.length > 0 || pendingTemplates.length > 0) && (
        <div className="border border-amber-200 bg-amber-50 text-amber-800 text-sm rounded-lg p-3 flex gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div className="space-y-2">
            {missingTemplates.length > 0 ? (
              <p>Your plans need {missingTemplates.length} reminder message{missingTemplates.length === 1 ? '' : 's'} approved by WhatsApp. Until then, reminders only reach customers who messaged you in the last 24 hours.</p>
            ) : (
              <p>Waiting for WhatsApp to approve your reminder messages (usually minutes to a few hours). See <Link href={`/dashboard/${projectId}/templates`} className="underline font-medium">Templates</Link>.</p>
            )}
            {missingTemplates.length > 0 && canManagePlans && (
              <button onClick={addTemplates} disabled={busy === 'templates'} className="text-xs px-3 py-1.5 rounded-lg bg-amber-600 text-white disabled:opacity-60">
                {busy === 'templates' ? 'Adding...' : 'Add them now'}
              </button>
            )}
          </div>
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ['Due this week', summary.due_this_week],
            ['Overdue', summary.overdue],
            ['To collect this month', `${summary.due_this_month ?? 0}${summary.due_amount_this_month ? ` · ${money(summary.due_amount_this_month)}` : ''}`],
            ['Renewed this month', `${summary.renewed_this_month}${summary.renewed_amount_this_month ? ` · ${money(summary.renewed_amount_this_month)}` : ''}`],
          ].map(([label, value]) => (
            <div key={label} className="border rounded-xl bg-white p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-xl font-semibold mt-1">{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Buttons on every renewal reminder ── */}
      {canManagePlans && (
        <div className="border rounded-xl bg-white px-4 py-3 space-y-2">
          <div>
            <h3 className="text-sm font-semibold">Reminder buttons</h3>
            <p className="text-xs text-muted-foreground">Renewal reminders always have "Renew now" and "Call us". You can add:</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <label className="flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 cursor-pointer">
              <input type="checkbox" checked={settings.not_now} onChange={e => saveSettings({ ...settings, not_now: e.target.checked })} />
              "Not now" <span className="text-muted-foreground">polite reply, then only a last reminder near the end</span>
            </label>
            <label className="flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 cursor-pointer">
              <input type="checkbox" checked={settings.stop} onChange={e => saveSettings({ ...settings, stop: e.target.checked })} />
              "Stop" <span className="text-muted-foreground">never message them again (fewer blocks)</span>
            </label>
          </div>
          {settings.not_now && (
            <label className="block text-xs space-y-1"><span>Reply when they tap "Not now" (empty = a friendly default)</span>
              <input className={input} maxLength={500} defaultValue={settings.sorry_message} key={settings.sorry_message}
                onBlur={e => e.target.value.trim() !== (settings.sorry_message || '') && saveSettings({ ...settings, sorry_message: e.target.value.trim() })}
                placeholder="No problem! We'll miss you 🙏 Whenever you're ready, just message us here." /></label>
          )}
        </div>
      )}

      {/* ── Plans ─────────────────────────────── */}
      <div className="border rounded-xl bg-white">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <h3 className="text-sm font-semibold">Plans</h3>
            <p className="text-xs text-muted-foreground">What you sell, e.g. "Gym monthly ₹1,500", "Tuition 3 months" or "RO service every 3 months".</p>
          </div>
          {canManagePlans && !planForm && (
            <button onClick={() => setPlanForm({ ...EMPTY_PLAN })} className="text-sm px-3 py-1.5 rounded-lg bg-black text-white flex items-center gap-1"><Plus size={14} /> New plan</button>
          )}
        </div>

        {planForm && (
          <div className="p-4 border-b bg-gray-50/60 space-y-3">
            <div className="grid md:grid-cols-2 gap-3">
              <label className="text-xs space-y-1"><span>Plan name</span>
                <input className={input} value={planForm.name} onChange={e => setPlanForm({ ...planForm, name: e.target.value })} placeholder="Monthly membership" /></label>
              <label className="text-xs space-y-1"><span>Renews every (months, empty = no renewal)</span>
                <input type="number" min="1" className={input} value={planForm.contractMonths} onChange={e => setPlanForm({ ...planForm, contractMonths: e.target.value })} /></label>
              <label className="text-xs space-y-1"><span>Service visit every (months, empty = no visits)</span>
                <input type="number" min="1" className={input} value={planForm.serviceMonths} onChange={e => setPlanForm({ ...planForm, serviceMonths: e.target.value })} /></label>
              <label className="text-xs space-y-1"><span>Price (₹)</span>
                <input type="number" min="0" className={input} value={planForm.renewal_price} onChange={e => setPlanForm({ ...planForm, renewal_price: e.target.value })} placeholder="2500" /></label>
              {parseInt(planForm.contractMonths, 10) > 0 && (
                <label className="text-xs space-y-1"><span>If they don't renew, follow up once</span>
                  <select className={input} value={planForm.winback_days} onChange={e => setPlanForm({ ...planForm, winback_days: e.target.value })}>
                    {WINBACK_CHOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {planForm.winback_days && <span className="block text-[11px] text-muted-foreground">Counted from the day the plan ends. WhatsApp charge ≈ {formatInr(perMessageInr('MARKETING'))} per follow-up.</span>}
                </label>
              )}
              {parseInt(planForm.contractMonths, 10) > 0 && plans.some(p => p.id !== planForm.id && p.is_active && p.contract_days) && (
                <div className="text-xs space-y-1 md:col-span-2">
                  <span>When renewing, customers can also switch to</span>
                  <div className="flex flex-wrap gap-2">
                    {plans.filter(p => p.id !== planForm.id && p.is_active && p.contract_days).map(p => {
                      const on = planForm.switch_plan_ids.includes(p.id)
                      return (
                        <label key={p.id} className={`flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 cursor-pointer ${on ? 'border-black bg-white' : 'bg-white/60'}`}>
                          <input type="checkbox" checked={on} onChange={() => setPlanForm({ ...planForm, switch_plan_ids: on ? planForm.switch_plan_ids.filter(x => x !== p.id) : [...planForm.switch_plan_ids, p.id] })} />
                          {p.name} <span className="text-muted-foreground">{[money(p.renewal_price), daysLabel(p.contract_days)].filter(Boolean).join(' · ')}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
              {parseInt(planForm.serviceMonths, 10) > 0 && (
                <label className="text-xs space-y-1 md:col-span-2"><span>Booking service for "Book visit" (from Appointments)</span>
                  <select className={input} value={planForm.appointment_service_id} onChange={e => setPlanForm({ ...planForm, appointment_service_id: e.target.value })}>
                    <option value="">None - the customer is handed to your team instead</option>
                    {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select></label>
              )}
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">Advanced options</summary>
              <div className="grid md:grid-cols-2 gap-3 mt-2">
                <label className="space-y-1"><span>Service reminders (days before; negative = days overdue)</span>
                  <input className={input} value={planForm.service_offsets} onChange={e => setPlanForm({ ...planForm, service_offsets: e.target.value })} /></label>
                <label className="space-y-1"><span>Renewal reminders (days before the plan ends)</span>
                  <input className={input} value={planForm.renewal_offsets} onChange={e => setPlanForm({ ...planForm, renewal_offsets: e.target.value })} /></label>
              </div>
            </details>
            <div className="flex gap-2">
              <button onClick={savePlan} disabled={busy === 'plan'} className="text-sm px-3 py-1.5 rounded-lg bg-black text-white">{busy === 'plan' ? 'Saving...' : 'Save plan'}</button>
              <button onClick={() => setPlanForm(null)} className="text-sm px-3 py-1.5 rounded-lg border">Cancel</button>
            </div>
          </div>
        )}

        {plans.length === 0 ? (
          <p className="text-sm text-muted-foreground px-4 py-6">No plans yet. {canManagePlans ? 'Create one to start adding customers.' : 'Ask an admin to create one.'}</p>
        ) : (
          <div className="divide-y">
            {plans.map(p => (
              <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.name} {!p.is_active && <span className="text-xs text-gray-400">(off)</span>}</p>
                  <p className="text-xs text-muted-foreground">
                    {[p.service_interval_days && `Service every ${daysLabel(p.service_interval_days)}`,
                      p.contract_days && `Renews every ${daysLabel(p.contract_days)}`,
                      p.renewal_price != null && money(p.renewal_price),
                      p.switch_plan_ids?.length && `can switch to ${p.switch_plan_ids.length} other plan${p.switch_plan_ids.length === 1 ? '' : 's'}`,
                      p.winback_days && `follow-up after ${daysLabel(p.winback_days)}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    WhatsApp charge ≈ {formatInr(yearlyReminderCost(p))} per customer per year (billed by Meta)
                  </p>
                </div>
                {canManagePlans && (
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => editPlan(p)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500" title="Edit"><Pencil size={14} /></button>
                    <button onClick={() => deletePlan(p)} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500" title="Delete"><Trash2 size={14} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Customers ─────────────────────────── */}
      <div className="border rounded-xl bg-white">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b flex-wrap">
          <h3 className="text-sm font-semibold">Customers {summary ? <span className="text-xs font-normal text-muted-foreground">({summary.customers} of {summary.limit} on your plan)</span> : null}</h3>
          <div className="flex gap-2">
            <button disabled={!activePlans.length} onClick={() => setImporting({ plan_id: activePlans[0]?.id || '', rows: null, result: null })} className="text-sm px-3 py-1.5 rounded-lg border flex items-center gap-1 disabled:opacity-40"><Upload size={14} /> Import CSV</button>
            <button disabled={!activePlans.length} onClick={() => setCustomerForm({ ...EMPTY_CUSTOMER, plan_id: activePlans[0]?.id || '' })} className="text-sm px-3 py-1.5 rounded-lg bg-black text-white flex items-center gap-1 disabled:opacity-40"><Plus size={14} /> Add customer</button>
          </div>
        </div>

        {importing && (
          <div className="p-4 border-b bg-gray-50/60 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <p className="font-medium">Import customers from a CSV file</p>
              <button onClick={() => setImporting(null)} className="p-1 rounded hover:bg-gray-100"><X size={14} /></button>
            </div>
            <p className="text-xs text-muted-foreground">Columns: <b>name</b>, <b>phone</b>, item, start_date, last_service_date. Dates as 2026-12-31 or 31/12/2026. In Excel: File, Save As, CSV.</p>
            <div className="grid md:grid-cols-2 gap-3">
              <select className={input} value={importing.plan_id} onChange={e => setImporting({ ...importing, plan_id: e.target.value })}>
                {activePlans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input type="file" accept=".csv,text/csv" onChange={e => onFile(e.target.files?.[0])} className="text-xs" />
            </div>
            {importing.rows && !importing.result && (
              <div className="space-y-2">
                <p className="text-xs">{importing.rows.length} row{importing.rows.length === 1 ? '' : 's'} found. First few:</p>
                <div className="text-xs border rounded-lg bg-white divide-y">
                  {importing.rows.slice(0, 5).map((r, i) => (
                    <p key={i} className="px-3 py-1.5">{r.name || '(no name)'} · <span className="font-mono">{r.phone || '(no phone)'}</span>{r.item ? ` · ${r.item}` : ''}</p>
                  ))}
                </div>
                <button onClick={runImport} disabled={busy === 'import'} className="text-sm px-3 py-1.5 rounded-lg bg-black text-white">{busy === 'import' ? 'Importing...' : `Import ${importing.rows.length}`}</button>
              </div>
            )}
            {importing.result && (
              <div className="text-xs space-y-1">
                <p className="text-green-700">{importing.result.added} added.</p>
                {importing.result.skipped_count > 0 && (
                  <>
                    <p className="text-amber-700">{importing.result.skipped_count} skipped:</p>
                    {importing.result.skipped.slice(0, 20).map((s, i) => (
                      <p key={i} className="text-muted-foreground">Row {s.row}{s.phone ? ` (${s.phone})` : ''}: {s.reason}</p>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {customerForm && (
          <div className="p-4 border-b bg-gray-50/60 space-y-3">
            <div className="grid md:grid-cols-3 gap-3">
              <label className="text-xs space-y-1"><span>Customer name</span>
                <input className={input} value={customerForm.customer_name} onChange={e => setCustomerForm({ ...customerForm, customer_name: e.target.value })} /></label>
              <label className="text-xs space-y-1"><span>WhatsApp number</span>
                <input className={input} value={customerForm.customer_phone} onChange={e => setCustomerForm({ ...customerForm, customer_phone: e.target.value })} placeholder="98765 43210" /></label>
              <label className="text-xs space-y-1"><span>Plan</span>
                <select className={input} value={customerForm.plan_id} onChange={e => setCustomerForm({ ...customerForm, plan_id: e.target.value })}>
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name}{p.is_active ? '' : ' (off)'}</option>)}
                </select></label>
              <label className="text-xs space-y-1"><span>Item / site (shown in the message)</span>
                <input className={input} value={customerForm.item_note} onChange={e => setCustomerForm({ ...customerForm, item_note: e.target.value })} placeholder="Kent RO, kitchen" /></label>
              <label className="text-xs space-y-1"><span>Start date</span>
                <input type="date" className={input} value={customerForm.start_date} onChange={e => setCustomerForm({ ...customerForm, start_date: e.target.value })} /></label>
              <label className="text-xs space-y-1"><span>Last service (optional)</span>
                <input type="date" className={input} value={customerForm.last_service_date} onChange={e => setCustomerForm({ ...customerForm, last_service_date: e.target.value })} /></label>
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">Advanced options</summary>
              <div className="grid md:grid-cols-3 gap-3 mt-2">
                <label className="space-y-1"><span>Next service (overrides the plan)</span>
                  <input type="date" className={input} value={customerForm.next_service_date} onChange={e => setCustomerForm({ ...customerForm, next_service_date: e.target.value })} /></label>
                <label className="space-y-1"><span>Plan ends (overrides the plan)</span>
                  <input type="date" className={input} value={customerForm.contract_end_date} onChange={e => setCustomerForm({ ...customerForm, contract_end_date: e.target.value })} /></label>
                <label className="space-y-1"><span>Notes (only you see these)</span>
                  <input className={input} value={customerForm.notes} onChange={e => setCustomerForm({ ...customerForm, notes: e.target.value })} /></label>
              </div>
            </details>
            <div className="flex gap-2">
              <button onClick={saveCustomer} disabled={busy === 'customer'} className="text-sm px-3 py-1.5 rounded-lg bg-black text-white">{busy === 'customer' ? 'Saving...' : 'Save customer'}</button>
              <button onClick={() => setCustomerForm(null)} className="text-sm px-3 py-1.5 rounded-lg border">Cancel</button>
            </div>
          </div>
        )}

        <div className="px-4 py-3 flex items-center gap-2 flex-wrap border-b">
          {VIEWS.map(v => (
            <button key={v.key} onClick={() => changeView(v.key)} className={`text-xs px-3 py-1.5 rounded-full border ${view === v.key ? 'bg-black text-white border-black' : 'bg-white'}`}>{v.label}</button>
          ))}
          <input className="ml-auto border rounded-lg px-3 py-1.5 text-xs w-full md:w-56" placeholder="Search name, number, item" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground px-4 py-6">{plans.length ? 'No customers here yet.' : 'Create a plan first, then add customers.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground bg-gray-50">
                <tr>
                  <th className="text-left font-medium px-4 py-2">Customer</th>
                  <th className="text-left font-medium px-4 py-2">Plan</th>
                  <th className="text-left font-medium px-4 py-2">Next service</th>
                  <th className="text-left font-medium px-4 py-2">Plan ends</th>
                  <th className="text-right font-medium px-4 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map(c => {
                  const svcDays = daysFromToday(c.next_service_date)
                  const endDays = daysFromToday(c.contract_end_date)
                  const plan = planById[c.plan_id]
                  return (
                    <FragmentRow key={c.id}>
                      <tr>
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{c.customer_name || '-'}</p>
                          <p className="text-xs text-muted-foreground font-mono">{c.customer_phone}</p>
                          {c.item_note && <p className="text-xs text-muted-foreground">{c.item_note}</p>}
                          <div className="flex gap-1 mt-1">
                            {c.opted_out && <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">Reminders off</span>}
                            {c.status === 'expired' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-red-600">Expired</span>}
                            {c.declined_at && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Said not now</span>}
                            {!c.declined_at && c.renewal_payment_status === 'link_sent' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">Payment link sent</span>}
                            {!c.declined_at && c.renewal_payment_status !== 'link_sent' && c.renewal_stage > 0 && c.status === 'active' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">Reminded</span>}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs">{plan?.name || '-'}</td>
                        <td className="px-4 py-2.5 text-xs">
                          {niceDate(c.next_service_date)}
                          {svcDays != null && <p className={svcDays < 0 ? 'text-red-600' : svcDays <= 7 ? 'text-amber-600' : 'text-muted-foreground'}>{svcDays < 0 ? `${-svcDays}d overdue` : svcDays === 0 ? 'today' : `in ${svcDays}d`}</p>}
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {niceDate(c.contract_end_date)}
                          {endDays != null && <p className={endDays < 0 ? 'text-red-600' : endDays <= 30 ? 'text-amber-600' : 'text-muted-foreground'}>{endDays < 0 ? `ended ${-endDays}d ago` : endDays === 0 ? 'today' : `in ${endDays}d`}</p>}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            {c.next_service_date && (
                              <button onClick={() => rowAction(c, 'done')} disabled={!!busy} title="Mark service done" className="p-1.5 rounded-lg hover:bg-green-50 text-gray-500 hover:text-green-600">
                                {busy === `done:${c.id}` ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}</button>
                            )}
                            <button onClick={() => rowAction(c, 'send')} disabled={!!busy || c.opted_out} title="Send reminder now" className="p-1.5 rounded-lg hover:bg-indigo-50 text-gray-500 hover:text-indigo-600 disabled:opacity-30">
                              {busy === `send:${c.id}` ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}</button>
                            <button onClick={() => toggleHistory(c)} title="History" className={`p-1.5 rounded-lg hover:bg-gray-100 ${historyFor === c.id ? 'text-indigo-600' : 'text-gray-500'}`}><History size={14} /></button>
                            <button onClick={() => editCustomer(c)} title="Edit" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><Pencil size={14} /></button>
                            <button onClick={() => rowAction(c, 'delete')} disabled={!!busy} title="Remove" className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                      {historyFor === c.id && (
                        <tr>
                          <td colSpan={5} className="px-4 pb-3 bg-gray-50/60">
                            {history.length === 0 ? <p className="text-xs text-muted-foreground py-2">Nothing yet.</p> : (
                              <ul className="text-xs space-y-1 py-2">
                                {history.map((h, i) => (
                                  <li key={i}><span className="text-muted-foreground">{new Date(h.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span> · {EVENT_LABELS[h.kind] || h.kind}{h.detail?.type ? ` (${h.detail.type})` : ''}{h.detail?.amount ? ` · ${money(h.detail.amount)}` : ''}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </FragmentRow>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function FragmentRow({ children }) {
  return <>{children}</>
}
