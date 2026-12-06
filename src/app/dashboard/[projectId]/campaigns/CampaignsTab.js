'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Send, CheckCircle, XCircle, Clock, Sparkles, RefreshCw } from 'lucide-react'
import * as XLSX from 'xlsx'
import { confirmDialog } from '@/components/confirmDialog'
import { uploadMedia } from '@/lib/uploadMedia'
import { varNumbers } from '../templates/templateShared'
import { estimateInr, perMessageInr, formatInr } from '@/lib/whatsapp-pricing'

// Countries offered for numbers written without a country code. Empty value =
// the country of the business's own WhatsApp number (decided on the server).
const CSV_REGIONS = ['IN', 'AE', 'SA', 'QA', 'KW', 'OM', 'BH', 'US', 'CA', 'GB', 'AU', 'NZ', 'SG', 'MY',
  'LK', 'NP', 'BD', 'PK', 'ZA', 'NG', 'KE', 'DE', 'FR', 'IT', 'ES', 'NL', 'IE']
const regionName = (code) => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) } catch { return code }
}

// What a template needs besides its message values, and whether campaigns
// can fill it. Mirrors backend/campaigns.py _template_header.
function templateNeeds(t) {
  const comps = t?.components || []
  const header = comps.find(c => c.type === 'HEADER')
  const buttons = comps.find(c => c.type === 'BUTTONS')
  if ((buttons?.buttons || []).some(b => b.type === 'URL' && String(b.url || '').includes('{{'))) {
    return { unsupported: 'has a link button with a variable' }
  }
  if (header && !['TEXT', 'IMAGE'].includes(header.format)) {
    return { unsupported: `has a ${String(header.format || '').toLowerCase()} header` }
  }
  if (header?.format === 'IMAGE') return { header: 'image' }
  if (header?.format === 'TEXT' && varNumbers(header.text).length) return { header: 'text', headerTemplate: header.text }
  return {}
}

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://api.askzavo.com'

// Template Library lives at its own route now (`/dashboard/[projectId]/templates`)
// — navigate there directly instead of a passed-in tab-switch callback.
export default function CampaignsTab({ project }) {
  const projectId = project?.id || project
  const router = useRouter()
  const goToTemplateLibrary = () => router.push(`/dashboard/${projectId}/templates`)
  const [campaigns, setCampaigns]     = useState([])
  const [templates, setTemplates]     = useState([])
  const [loading, setLoading]         = useState(true)
  const [showCreate, setShowCreate]   = useState(false)
  const [sending, setSending]         = useState(false)
  const [syncing, setSyncing]         = useState(false)
  const [error, setError]             = useState(null)

  // Form state
  const [name, setName]               = useState('')
  const [selectedTemplate, setSelectedTemplate] = useState(null)
  const [variables, setVariables]     = useState([])
  // For templates with a header: the image on top, or the header's {{1}}.
  const [headerImageUrl, setHeaderImageUrl] = useState('')
  const [headerText, setHeaderText]   = useState('')
  const [uploadingHeader, setUploadingHeader] = useState(false)
  const [recipientFilter, setRecipientFilter] = useState('whatsapp')
  const [tagFilter, setTagFilter]     = useState('')
  const [availableTags, setAvailableTags] = useState([])
  const [csvContacts, setCsvContacts] = useState([])
  // Server's check of the uploaded numbers: final form, and what's skipped.
  const [csvRegion, setCsvRegion]     = useState('')
  const [numberCheck, setNumberCheck] = useState(null)
  const [checkingNumbers, setCheckingNumbers] = useState(false)
  const [sendTiming, setSendTiming]   = useState('now') // now | later
  const [scheduledAt, setScheduledAt] = useState('')
  const [recurrence, setRecurrence]   = useState('none') // none | daily | weekly | monthly
  const [cancellingId, setCancellingId] = useState(null)
  const [editingCampaignId, setEditingCampaignId] = useState(null) // null = creating new
  const [counting, setCounting]       = useState(false)

  // Idempotency key for campaign creation, minted once per form session and
  // rotated after a successful send. The server rejects a repeat of the same
  // token, so a double-click or a retry after a timeout can't message
  // everyone twice — there is no undo for a sent WhatsApp template.
  const clientTokenRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  )

  // Every write here used to assume res.json() would parse and that a
  // failure was reportable — a proxy 502 returns HTML, not JSON.
  const readError = async (res, fallback) => {
    try {
      const body = await res.json()
      return body?.error || body?.detail || fallback
    } catch {
      return fallback
    }
  }

  const handleCsvUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls')
    // Same reader for both, and every cell read as text: a hand-split CSV broke
    // on quoted commas, and number conversion drops a leading + or 0.
    const wb = isExcel
      ? XLSX.read(await file.arrayBuffer())
      : XLSX.read(await file.text(), { type: 'string', raw: true })
    const ws = wb.Sheets[wb.SheetNames[0]]
    parseRows(XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }))
    e.target.value = ''   // picking the same file again re-reads it
  }

  const parseRows = (rows) => {
    if (rows.length < 2) return
    const headers = rows[0].map(h => h.toLowerCase().trim())
    const phoneIdx = headers.findIndex(h => h.includes('phone') || h.includes('mobile') || h.includes('number'))
    const nameIdx  = headers.findIndex(h => h.includes('name'))
    if (phoneIdx === -1) { setError('No phone column found.'); return }
    // Numbers are sent as written; the server decides what each one really is
    // (and skips what it can't be sure of), so the preview and the send agree.
    const contacts = rows.slice(1)
      .map(row => ({
        phone: String(row[phoneIdx] ?? '').trim(),
        name:  nameIdx >= 0 ? String(row[nameIdx] ?? '').trim() : '',
      }))
      .filter(c => c.phone)
    setCsvContacts(contacts)
    setError(null)
    checkNumbers(contacts, csvRegion)
  }

  const checkNumbers = async (contacts, region) => {
    setNumberCheck(null)
    if (!contacts.length) return
    setCheckingNumbers(true)
    try {
      const res = await fetch('/api/campaigns/check-numbers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, contacts, region: region || null }),
      })
      if (!res.ok) { setError(await readError(res, 'Could not check the numbers.')); return }
      setNumberCheck(await res.json())
    } catch {
      setError('Could not reach the server to check the numbers.')
    } finally {
      setCheckingNumbers(false)
    }
  }

  const fetchData = async () => {
    setLoading(true)
    try {
      const [campRes, tmplRes] = await Promise.all([
        fetch(`/api/campaigns?projectId=${projectId}`),
        fetch(`/api/campaigns/templates?projectId=${projectId}`),
      ])
      // Both of these used to fail silently, so a 403 on the campaigns tab
      // looked exactly like "you have no campaigns yet".
      if (campRes.ok) {
        const campData = await campRes.json()
        setCampaigns(Array.isArray(campData) ? campData : [])
        setError(null)
      } else {
        setCampaigns([])
        setError(await readError(campRes, 'Could not load your campaigns.'))
      }
      if (tmplRes.ok) {
        const tmplData = await tmplRes.json()
        setTemplates(Array.isArray(tmplData) ? tmplData : [])
      } else {
        setTemplates([])
      }
    } catch (err) {
      console.error('CampaignsTab fetch error:', err)
      setError('Could not reach the server. Check your connection.')
    }
    setLoading(false)
  }

  // Sync templates from Meta — fetches live approval status
  const syncTemplates = async () => {
    setSyncing(true)
    try {
      const res = await fetch(`/api/template-library/sync/${projectId}`)
      if (res.ok) {
        const data = await res.json()
        // Filter only APPROVED templates for campaign use
        const approved = (data.templates || []).filter(t => t.status === 'APPROVED')
        setTemplates(approved)
      } else {
        setError('Failed to sync templates from Meta')
      }
    } catch (e) {
      setError('Sync failed')
    }
    setSyncing(false)
  }

  useEffect(() => { fetchData() }, [projectId])

  // Pull the set of tags that actually exist on leads, so "By tag" picks
  // from real values instead of asking the user to type one blind.
  useEffect(() => {
    if (!projectId) return
    // /api/leads is paged now and returns { leads, total } rather than a bare
    // array. Only the first page's tags are offered here, which is why the
    // "By tag" field stays free text — a tag that exists further down the
    // list still works, it just isn't suggested.
    fetch(`/api/leads?projectId=${projectId}&limit=500`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const leads = Array.isArray(data) ? data : (data?.leads || [])
        const tags = Array.from(new Set(leads.flatMap(l => l.tags || []))).sort()
        setAvailableTags(tags)
      })
      .catch(() => {})
  }, [projectId])

  const selectTemplate = (t) => {
    if (templateNeeds(t).unsupported) return
    setSelectedTemplate(t)
    const body = t.components?.find(c => c.type === "BODY")
    // One field per distinct variable: "{{1}} ... {{1}}" is still one value.
    setVariables(Array(varNumbers(body?.text).length).fill(""))
    setHeaderImageUrl('')
    setHeaderText('')
  }

  const onHeaderImage = async (file) => {
    if (!file) return
    if (!/\.(jpe?g|png)$/i.test(file.name)) return setError('Header image: use a JPG or PNG.')
    if (file.size > 5 * 1024 * 1024) return setError('Header image: 5MB at most.')
    setError(null)
    setUploadingHeader(true)
    const { url, error: upErr } = await uploadMedia(file, 'wa-template')
    setUploadingHeader(false)
    if (upErr) return setError(upErr)
    setHeaderImageUrl(url)
  }

  const resetForm = () => {
    setShowCreate(false)
    setName('')
    setSelectedTemplate(null)
    setVariables([])
    setHeaderImageUrl('')
    setHeaderText('')
    setCsvContacts([])
    setNumberCheck(null)
    setCsvRegion('')
    setRecipientFilter('whatsapp')
    setTagFilter('')
    setSendTiming('now')
    setScheduledAt('')
    setRecurrence('none')
    setEditingCampaignId(null)
    // New form session, new idempotency key.
    clientTokenRef.current =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  }

  const handleSend = async () => {
    if (!name.trim()) return setError("Campaign name is required")
    if (!selectedTemplate) return setError("Select a template")
    const needs = templateNeeds(selectedTemplate)
    if (needs.header === 'image' && !headerImageUrl) return setError("Upload the image for this template's header")
    if (needs.header === 'text' && !headerText.trim()) return setError("Fill in the header value")
    if (variables.some(v => !String(v).trim())) return setError("Fill in every template variable")
    if (recipientFilter === 'csv' && csvContacts.length === 0) return setError("Upload a CSV file first")
    if (recipientFilter === 'csv' && checkingNumbers) return setError("Still checking the numbers - one moment")
    if (recipientFilter === 'csv' && !numberCheck) return setError("The numbers haven't been checked yet - upload the file again")
    if (recipientFilter === 'csv' && numberCheck.ready_count === 0) {
      return setError("None of the numbers in this file can be used - see the reasons under the upload")
    }
    if (recipientFilter === 'tag' && !tagFilter) return setError("Pick a tag first")
    if (sendTiming === 'later') {
      if (!scheduledAt) return setError("Pick a date and time first")
      if (new Date(scheduledAt) <= new Date()) return setError("Scheduled time must be in the future")
    }
    if (recurrence !== 'none' && recipientFilter === 'csv') {
      return setError("Recurring campaigns can't use a one-time CSV upload - pick a live filter instead")
    }
    setError(null)

    // Every recipient is one WhatsApp message billed by Meta, and there was
    // no confirmation of any kind before this. Ask with the REAL number —
    // for a server-side filter the browser can't know it, so fetch it.
    let recipientCount = recipientFilter === 'csv' ? numberCheck.ready_count : 0
    let skippedCount = recipientFilter === 'csv' ? numberCheck.skipped_count : 0
    if (recipientFilter !== 'csv') {
      setCounting(true)
      try {
        const params = new URLSearchParams({
          projectId,
          recipient_filter: recipientFilter,
          ...(tagFilter ? { tag_filter: tagFilter } : {}),
        })
        const countRes = await fetch(`/api/campaigns/recipient-count?${params}`)
        if (!countRes.ok) {
          setError(await readError(countRes, 'Could not work out who this would go to.'))
          return
        }
        const countData = await countRes.json()
        recipientCount = countData.count
        skippedCount = countData.skipped_count || 0
        if (countData.over_limit) {
          setError(`This would message ${countData.count} people. A single campaign can reach at most ${countData.max} - narrow the filter or split it up.`)
          return
        }
      } catch {
        setError('Could not reach the server. Try again.')
        return
      } finally {
        setCounting(false)
      }
    }

    if (recipientCount === 0) {
      return setError('No contacts match this filter.')
    }

    const when = sendTiming === 'later' ? 'be scheduled for' : 'send now to'
    const verb = editingCampaignId ? 'Update this campaign to reach' : `This will ${when}`
    if (!(await confirmDialog({
      title: editingCampaignId ? 'Update this campaign?' : sendTiming === 'later' ? 'Schedule this campaign?' : 'Send this campaign?',
      description:
        `${verb} ${recipientCount} ${recipientCount === 1 ? 'person' : 'people'}, using the "${selectedTemplate.name}" template.\n\n` +
        (skippedCount
          ? `${skippedCount} ${skippedCount === 1 ? 'number is' : 'numbers are'} skipped - missing a country code or not a valid number. They won't be messaged or charged.\n\n`
          : '') +
        `Estimated WhatsApp charge: about ${formatInr(estimateInr(recipientCount, selectedTemplate.category))} ` +
        `(${formatInr(perMessageInr(selectedTemplate.category))} per message incl. GST, ${String(selectedTemplate.category || 'marketing').toLowerCase()} rate for Indian numbers). ` +
        `Meta bills this to your WhatsApp account, not Zavo. Numbers outside India cost more.

` +
        `This can't be undone once sending starts.`,
      confirmText: editingCampaignId ? 'Update' : sendTiming === 'later' ? 'Schedule' : 'Send',
    }))) return

    setSending(true)

    const payload = {
      projectId,
      name,
      template_name: selectedTemplate.name,
      template_language: selectedTemplate.language || 'en_US',
      variables,
      header_image_url: templateNeeds(selectedTemplate).header === 'image' ? headerImageUrl : null,
      header_text: templateNeeds(selectedTemplate).header === 'text' ? headerText : null,
      recipient_filter: recipientFilter,
      tag_filter: tagFilter || null,
      csv_contacts: recipientFilter === 'csv' ? csvContacts : null,
      csv_region: recipientFilter === 'csv' ? (csvRegion || null) : null,
      // datetime-local has no timezone info — treat it as local time and
      // convert to a proper ISO string with offset for the backend.
      scheduled_at: sendTiming === 'later' ? new Date(scheduledAt).toISOString() : null,
      recurrence: sendTiming === 'later' && recurrence !== 'none' ? recurrence : null,
      // Minted once per form session. A double-click or a retry after a
      // timeout used to create a second campaign and message everyone twice.
      client_token: clientTokenRef.current,
    }

    try {
      const res = editingCampaignId
        ? await fetch(`/api/campaigns/${editingCampaignId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/campaigns', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })

      if (res.ok) {
        resetForm()
        setTimeout(fetchData, editingCampaignId ? 0 : 2000)
      } else {
        setError(await readError(res, 'Failed to save campaign'))
      }
    } catch {
      setError('Could not reach the server. Your campaign was not sent.')
    } finally {
      setSending(false)
    }
  }

  const openEditCampaign = (campaign) => {
    const tv = campaign.template_variables || {}
    const matchedTemplate = templates.find(t => t.name === campaign.template_name) || {
      name: campaign.template_name,
      language: tv.language || 'en_US',
      components: [],
    }
    setSelectedTemplate(matchedTemplate)
    setName(campaign.name)
    setVariables(tv.variables && tv.variables.length ? tv.variables : Array((tv.variables || []).length).fill(''))
    setHeaderImageUrl(tv.header?.image || '')
    setHeaderText(tv.header?.text || '')
    setRecipientFilter(campaign.recipient_filter || 'all')
    setTagFilter(campaign.tag_filter || '')
    setCsvContacts([])
    setNumberCheck(null)
    setCsvRegion('')
    setSendTiming('later')
    // scheduled_at is stored as UTC ISO — datetime-local inputs need
    // "YYYY-MM-DDTHH:mm" in the browser's local time.
    const dt = new Date(campaign.scheduled_at)
    setScheduledAt(new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16))
    setRecurrence(campaign.recurrence || 'none')
    setEditingCampaignId(campaign.id)
    setError(null)
    setShowCreate(true)
  }

  const handleCancel = async (campaignId) => {
    if (!(await confirmDialog({ title: 'Cancel this scheduled campaign?', description: 'It will not be sent.', confirmText: 'Cancel campaign', cancelText: 'Keep it' }))) return
    setCancellingId(campaignId)
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/cancel`, { method: 'POST' })
      if (!res.ok) {
        setError(await readError(res, 'Could not cancel that campaign.'))
        return
      }
      setError(null)
      await fetchData()
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setCancellingId(null)
    }
  }

  const statusBadge = (status) => {
    const map = {
      draft:     { color: 'bg-gray-100 text-gray-600',   icon: <Clock size={11} />,        label: 'Draft' },
      scheduled: { color: 'bg-indigo-100 text-indigo-700', icon: <Clock size={11} />,      label: 'Scheduled' },
      sending:   { color: 'bg-blue-100 text-blue-600',   icon: <Send size={11} />,         label: 'Sending...' },
      sent:      { color: 'bg-green-100 text-green-700', icon: <CheckCircle size={11} />,  label: 'Sent' },
      cancelled: { color: 'bg-gray-100 text-gray-500',   icon: <XCircle size={11} />,      label: 'Cancelled' },
      failed:    { color: 'bg-red-100 text-red-600',     icon: <XCircle size={11} />,      label: 'Failed' },
    }
    const s = map[status] || map.draft
    return (
      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${s.color}`}>
        {s.icon} {s.label}
      </span>
    )
  }

  const templateStatusBadge = (status) => {
    const map = {
      APPROVED: 'bg-green-100 text-green-700',
      PENDING:  'bg-yellow-100 text-yellow-700',
      REJECTED: 'bg-red-100 text-red-600',
    }
    return (
      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${map[status] || 'bg-gray-100 text-gray-600'}`}>
        {status}
      </span>
    )
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading campaigns...</div>

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Campaigns</h2>
          <p className="text-sm text-muted-foreground">Send WhatsApp template messages to your contacts</p>
        </div>
        <div className="flex gap-2">
          <button onClick={goToTemplateLibrary}
            className="flex items-center gap-1.5 border text-sm px-4 py-2 rounded-lg hover:bg-muted">
            <Sparkles size={14} className="text-yellow-500" /> Template Library
          </button>
          <button onClick={() => { if (showCreate) { resetForm() } else { setEditingCampaignId(null); setShowCreate(true) } }}
            className="flex items-center gap-1.5 bg-blue-600 text-white text-sm px-4 py-2 rounded-lg hover:bg-blue-700">
            <Plus size={14} /> New Campaign
          </button>
        </div>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="border rounded-xl p-5 space-y-4 bg-blue-50/30">
          <h3 className="font-medium text-sm">{editingCampaignId ? 'Edit Scheduled Campaign' : 'Create Campaign'}</h3>
          {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</p>}

          {/* Name */}
          <div>
            <label className="text-xs font-medium text-muted-foreground">Campaign name</label>
            <input className="mt-1 w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-200"
              placeholder="e.g. Diwali Offer 2026"
              value={name} onChange={e => setName(e.target.value)} />
          </div>

          {/* Template selection */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-muted-foreground">Select template</label>
              <button onClick={syncTemplates} disabled={syncing}
                className="flex items-center gap-1 text-xs text-blue-600 hover:underline disabled:opacity-50">
                <RefreshCw size={11} className={syncing ? 'animate-spin' : ''} />
                {syncing ? 'Syncing...' : 'Sync from Meta'}
              </button>
            </div>

            {templates.length === 0 ? (
              <div className="border rounded-lg p-4 text-sm text-muted-foreground text-center space-y-2">
                <p>No approved templates found.</p>
                <p className="text-xs">Add templates via <button onClick={goToTemplateLibrary} className="text-blue-600 underline">Template Library</button> or click <strong>Sync from Meta</strong> if you already have approved templates.</p>
              </div>
            ) : (
              <div className="mt-1 space-y-2 max-h-48 overflow-y-auto">
                {templates.map(t => {
                  const body = t.components?.find(c => c.type === "BODY")
                  const needs = templateNeeds(t)
                  return (
                    <div key={`${t.name}|${t.language}`}
                      onClick={() => selectTemplate(t)}
                      className={`border rounded-lg p-3 transition-colors ${
                        needs.unsupported ? 'opacity-60 cursor-not-allowed'
                          : selectedTemplate?.name === t.name
                          ? 'border-blue-500 bg-blue-50 cursor-pointer'
                          : 'hover:bg-muted/50 cursor-pointer'
                      }`}>
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium">{t.name}{needs.header === 'image' ? ' · 🖼️' : ''}</p>
                        {templateStatusBadge(t.status)}
                      </div>
                      {body && <p className="text-xs text-muted-foreground mt-1 truncate">{body.text}</p>}
                      {needs.unsupported && (
                        <p className="text-[11px] text-amber-700 mt-1">Can&apos;t be sent from campaigns yet - it {needs.unsupported}.</p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Header: the image on top, or the header's {{1}} */}
          {selectedTemplate && templateNeeds(selectedTemplate).header === 'image' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground">Header image</label>
              <div className="mt-1 flex items-center gap-3">
                {headerImageUrl && <img src={headerImageUrl} alt="" className="h-16 w-24 object-cover rounded border" />}
                <label className="text-sm border rounded-lg px-3 py-1.5 hover:bg-muted cursor-pointer">
                  {uploadingHeader ? 'Uploading...' : headerImageUrl ? 'Replace image' : 'Upload image'}
                  <input type="file" accept="image/jpeg,image/png" className="hidden" disabled={uploadingHeader}
                    onChange={e => { onHeaderImage(e.target.files?.[0]); e.target.value = '' }} />
                </label>
                <span className="text-[11px] text-muted-foreground">JPG or PNG, up to 5MB. Shown on top of the message.</span>
              </div>
            </div>
          )}
          {selectedTemplate && templateNeeds(selectedTemplate).header === 'text' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground">Header value</label>
              <p className="text-[11px] text-muted-foreground">{templateNeeds(selectedTemplate).headerTemplate}</p>
              <input
                className="mt-1 w-full border rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                placeholder="Value for {{1}} in the header" maxLength={60}
                value={headerText} onChange={e => setHeaderText(e.target.value)} />
            </div>
          )}

          {/* Variables */}
          {selectedTemplate && variables.length > 0 && (
            <div>
              <label className="text-xs font-medium text-muted-foreground">Template variables</label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Everyone gets the same text, except <span className="font-mono">{'{name}'}</span> - that becomes each person's own first name
                (or "there" if we don't have it). Tap "Contact's name" to add it.
              </p>
              <div className="mt-1 space-y-2">
                {variables.map((v, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-16 shrink-0">{`{{${i + 1}}}`}</span>
                    <input
                      className="flex-1 border rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                      placeholder={`Value for {{${i + 1}}}`}
                      value={v}
                      onChange={e => {
                        const newVars = [...variables]
                        newVars[i] = e.target.value
                        setVariables(newVars)
                      }}
                    />
                    <button type="button"
                      className="text-xs border rounded-lg px-2 py-1.5 shrink-0 hover:bg-muted"
                      onClick={() => {
                        const newVars = [...variables]
                        newVars[i] = '{name}'
                        setVariables(newVars)
                      }}>
                      Contact's name
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recipients */}
          <div>
            <label className="text-xs font-medium text-muted-foreground">Send to</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {[
                { value: 'all', label: 'All contacts' },
                { value: 'whatsapp', label: 'WhatsApp only' },
                { value: 'web', label: 'Web leads only' },
                { value: 'tag', label: '🏷️ By tag' },
                { value: 'csv', label: '📂 Upload CSV/Excel' },
              ].map(opt => (
                <button key={opt.value}
                  onClick={() => setRecipientFilter(opt.value)}
                  className={`text-xs border rounded-lg px-3 py-2 transition-colors ${
                    recipientFilter === opt.value
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'hover:bg-muted/50'
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>

            {recipientFilter === 'tag' && (
              <div className="mt-3 space-y-2">
                {availableTags.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No tags exist yet - add tags to leads in the Leads tab first.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {availableTags.map(tag => (
                      <button key={tag} type="button" onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
                        className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                          tagFilter === tag ? 'bg-indigo-600 text-white border-indigo-600' : 'hover:bg-muted'
                        }`}>
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {recipientFilter === 'csv' && (
              <div className="mt-3 space-y-2">
                <div className="border-2 border-dashed rounded-lg p-4 text-center cursor-pointer hover:bg-muted/30"
                  onClick={() => document.getElementById('csv-upload').click()}>
                  <input id="csv-upload" type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleCsvUpload} />
                  {csvContacts.length > 0 ? (
                    <p className="text-sm text-muted-foreground">{csvContacts.length} rows in the file · click to upload a different one</p>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground">Click to upload CSV or Excel file</p>
                      <p className="text-xs text-muted-foreground mt-1">Required column: phone - Optional: name. Best: numbers with country code (+91…)</p>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Numbers without a country code are from</span>
                  <select value={csvRegion}
                    onChange={e => { setCsvRegion(e.target.value); checkNumbers(csvContacts, e.target.value) }}
                    className="border rounded-lg px-2 py-1 text-xs bg-white">
                    <option value="">Same country as my WhatsApp number</option>
                    {CSV_REGIONS.map(r => <option key={r} value={r}>{regionName(r)}</option>)}
                  </select>
                </div>

                {checkingNumbers && <p className="text-xs text-muted-foreground">Checking numbers…</p>}
                {numberCheck && !checkingNumbers && (
                  <div className="text-xs space-y-2">
                    <p className="text-green-700 font-medium">
                      ✅ {numberCheck.ready_count} ready
                      <span className="text-muted-foreground font-normal">
                        {' '}· numbers without a code read as {regionName(numberCheck.region)} (+{numberCheck.calling_code})
                        {numberCheck.duplicates ? ` · ${numberCheck.duplicates} duplicate${numberCheck.duplicates === 1 ? '' : 's'} removed` : ''}
                      </span>
                    </p>
                    {numberCheck.ready.length > 0 && (
                      <div className="text-muted-foreground bg-muted/30 rounded p-2">
                        {numberCheck.ready.map((c, i) => (
                          <p key={i}><span className="font-mono">{c.phone}</span>{c.name ? ` - ${c.name}` : ''}</p>
                        ))}
                        {numberCheck.ready_count > numberCheck.ready.length && <p>...and {numberCheck.ready_count - numberCheck.ready.length} more</p>}
                      </div>
                    )}
                    {numberCheck.skipped_count > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded p-2 text-amber-800 max-h-40 overflow-y-auto">
                        <p className="font-medium">⚠️ {numberCheck.skipped_count} skipped - they won't be messaged or charged:</p>
                        {numberCheck.skipped.map((c, i) => (
                          <p key={i}><span className="font-mono">{c.phone || '(empty)'}</span>{c.name ? ` - ${c.name}` : ''}: {c.reason}</p>
                        ))}
                        {numberCheck.skipped_count > numberCheck.skipped.length && <p>...and {numberCheck.skipped_count - numberCheck.skipped.length} more</p>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* When to send — editing a scheduled campaign always keeps it scheduled */}
          <div>
            <label className="text-xs font-medium text-muted-foreground">When</label>
            {!editingCampaignId && (
              <div className="mt-1 grid grid-cols-2 gap-2">
                {[
                  { value: 'now', label: 'Send now' },
                  { value: 'later', label: '🕒 Schedule for later' },
                ].map(opt => (
                  <button key={opt.value}
                    onClick={() => setSendTiming(opt.value)}
                    className={`text-xs border rounded-lg px-3 py-2 transition-colors ${
                      sendTiming === opt.value
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'hover:bg-muted/50'
                    }`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            {sendTiming === 'later' && (
              <>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={e => setScheduledAt(e.target.value)}
                  min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  className="mt-2 w-full border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                />
                {recipientFilter !== 'csv' && (
                  <div className="mt-2">
                    <label className="text-xs font-medium text-muted-foreground">Repeat</label>
                    <div className="mt-1 grid grid-cols-4 gap-1.5">
                      {[
                        { value: 'none', label: "Doesn't repeat" },
                        { value: 'daily', label: 'Daily' },
                        { value: 'weekly', label: 'Weekly' },
                        { value: 'monthly', label: 'Monthly' },
                      ].map(opt => (
                        <button key={opt.value}
                          onClick={() => setRecurrence(opt.value)}
                          className={`text-xs border rounded-lg px-2 py-1.5 transition-colors ${
                            recurrence === opt.value
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'hover:bg-muted/50'
                          }`}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {recurrence !== 'none' && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Each run re-checks your "{recipientFilter}" filter fresh - new matching leads get included automatically.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2">
            <button onClick={resetForm}
              className="flex-1 border rounded-lg px-4 py-2 text-sm hover:bg-muted">
              Cancel
            </button>
            <button onClick={handleSend} disabled={sending || counting}
              className="flex-1 bg-blue-600 text-white rounded-lg px-4 py-2 text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-1.5">
              {counting ? 'Checking recipients...'
                : sending
                ? (editingCampaignId ? 'Saving...' : sendTiming === 'later' ? 'Scheduling...' : 'Sending...')
                : editingCampaignId ? <><Clock size={13} /> Save Changes</>
                : sendTiming === 'later' ? <><Clock size={13} /> Schedule Campaign</> : <><Send size={13} /> Send Campaign</>}
            </button>
          </div>
        </div>
      )}

      {/* Campaigns list */}
      {campaigns.length === 0 ? (
        <div className="text-center py-12 text-sm text-muted-foreground border rounded-xl">
          No campaigns yet. Create your first campaign to reach your contacts.
        </div>
      ) : (
        <div className="border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Name</th>
                <th className="text-left px-4 py-3 font-medium">Template</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-left px-4 py-3 font-medium">Sent</th>
                <th className="text-left px-4 py-3 font-medium">Failed</th>
                <th className="text-left px-4 py-3 font-medium">Date</th>
                <th className="text-left px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c, i) => (
                <tr key={c.id} className={i % 2 === 0 ? 'bg-white' : 'bg-muted/20'}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{c.template_name}</td>
                  <td className="px-4 py-3">{statusBadge(c.status)}</td>
                  <td className="px-4 py-3">
                    <span className="text-green-700 font-medium">{c.sent_count}</span>
                    <span className="text-muted-foreground">/{c.total_count}</span>
                  </td>
                  <td className="px-4 py-3 text-red-600">{c.failed_count}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {c.status === 'scheduled' && c.scheduled_at
                      ? (
                        <>
                          Scheduled: {new Date(c.scheduled_at).toLocaleString()}
                          {c.recurrence && (
                            <div className="text-indigo-600 mt-0.5">
                              Repeats: {c.recurrence.charAt(0).toUpperCase() + c.recurrence.slice(1)}
                            </div>
                          )}
                        </>
                      )
                      : new Date(c.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    {c.status === 'scheduled' && (
                      <div className="flex gap-1.5">
                        {c.recipient_filter !== 'csv' && (
                          <button onClick={() => openEditCampaign(c)}
                            className="text-xs text-blue-600 border border-blue-200 rounded px-2 py-1 hover:bg-blue-50">
                            Edit
                          </button>
                        )}
                        <button onClick={() => handleCancel(c.id)} disabled={cancellingId === c.id}
                          className="text-xs text-red-600 border border-red-200 rounded px-2 py-1 hover:bg-red-50 disabled:opacity-50">
                          {cancellingId === c.id ? 'Cancelling...' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}