'use client'

import { useChat } from '@ai-sdk/react'
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from 'ai'
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BarChart3,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Code2,
  Command,
  FileText,
  FolderCode,
  Gamepad2,
  Globe2,
  Eye,
  Menu,
  PanelsTopLeft,
  Moon,
  MoreHorizontal,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Search,
  Settings2,
  Sparkles,
  Sun,
  TerminalSquare,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MODEL_OPTIONS, isOpenRouterModel, type AgentModel } from '@/lib/agent-models'
import type { OpenRouterModel } from '@/lib/openrouter-models'
import type { ProjectType } from '@/lib/build-contract'
import BuildStudio from '@/components/build-studio'

const buildIdeas: Array<{ icon: typeof Globe2; type: ProjectType; label: string; detail: string; prompt: string }> = [
  { icon: Globe2, type: 'website', label: 'Launch a website', detail: 'A polished public-facing site', prompt: 'Build a distinctive launch website for a small independent coffee roaster. Include a clear product story, featured blends, opening hours, and a mobile-friendly contact section.' },
  { icon: PanelsTopLeft, type: 'webApp', label: 'Build a web app', detail: 'A useful interactive tool', prompt: 'Build a focused personal project tracker with a clean dashboard, task creation, status filters, and responsive layouts. Keep data in memory and make the limitations clear.' },
  { icon: Gamepad2, type: 'game', label: 'Make a game', detail: 'A playable browser game', prompt: 'Build a polished one-screen arcade game with keyboard and touch controls, a score display, clear instructions, and a restart button.' },
]

const assistPrompts = [
  { icon: Globe2, label: 'Draft a research brief', prompt: 'Draft a research brief about reliable AI agents. Clearly separate suggested research questions from verified facts, and do not invent citations.' },
  { icon: BarChart3, label: 'Analyze a dataset', prompt: 'Analyze this CSV and summarize the key trends. Use the attached dataset if available.' },
  { icon: FileText, label: 'Draft a roadmap', prompt: 'Create a practical three-step roadmap for launching a customer support agent.' },
]

type ArtifactTab = 'preview' | 'source' | 'export'
type ToolPart = {
  type: string
  state?: string
  toolCallId?: string
  input?: Record<string, unknown>
  output?: unknown
  approval?: { id?: string; approved?: boolean; requestReason?: string }
}

function readText(part: UIMessage['parts'][number]) {
  return part.type === 'text' ? part.text : ''
}

function getToolLabel(type: string) {
  return ({
    'tool-deepWebResearch': 'Web research',
    'tool-executeSandboxCode': 'Data analysis',
    'tool-generateArtifact': 'Artifact draft',
    'tool-triggerExternalAction': 'External action',
  } as Record<string, string>)[type] ?? 'Agent step'
}

function SideBar({
  collapsed,
  mobileVisible,
  projectType,
  onToggle,
  onNewChat,
  onChannels,
  onProjectType,
}: {
  collapsed: boolean
  mobileVisible: boolean
  projectType: ProjectType
  onToggle: () => void
  onNewChat: () => void
  onChannels: () => void
  onProjectType: (value: ProjectType) => void
}) {
  if (collapsed) {
    return (
      <aside className="sidebar sidebar-collapsed">
        <button className="icon-button" onClick={onToggle} aria-label="Expand sidebar"><ArrowRight /></button>
        <button className="icon-button new-icon" onClick={onNewChat} aria-label="Start a new build"><Plus /></button>
        <div className="sidebar-spacer" />
        <div className="avatar-mini" aria-label="Orbit builder">O</div>
      </aside>
    )
  }

  return <aside className={`sidebar ${mobileVisible ? 'mobile-visible' : ''}`}>
    <div className="brand-row">
      <div className="brand-mark"><Sparkles /></div>
      <span className="brand-name">orbit</span>
      <button className="icon-button sidebar-toggle" onClick={onToggle} aria-label="Collapse sidebar"><ArrowLeft /></button>
    </div>
    <div className="workspace-switcher">
      <span className="workspace-avatar">O</span>
      <span className="workspace-copy"><strong>Orbit Studio</strong><small>Build workspace</small></span>
      <span className="workspace-status" aria-label="AI builder ready" />
    </div>
    <button className="new-chat-button" onClick={onNewChat}><Plus /> New build <span className="shortcut">⌘ K</span></button>
    <div className="sidebar-label">BUILD TARGET</div>
    <button className={`nav-row ${projectType === 'website' ? 'active' : ''}`} onClick={() => onProjectType('website')}><Globe2 /> Website {projectType === 'website' && <span className="nav-dot" />}</button>
    <button className={`nav-row ${projectType === 'webApp' ? 'active' : ''}`} onClick={() => onProjectType('webApp')}><PanelsTopLeft /> Web app {projectType === 'webApp' && <span className="nav-dot" />}</button>
    <button className={`nav-row ${projectType === 'game' ? 'active' : ''}`} onClick={() => onProjectType('game')}><Gamepad2 /> Game {projectType === 'game' && <span className="nav-dot" />}</button>
    <div className="sidebar-label sidebar-tools-label">WORKSPACE</div>
    <button className="nav-row" onClick={onChannels}><FileText /> Channels <ChevronRight className="nav-trailing" /></button>
    <div className="sidebar-spacer" />
    <div className="sidebar-safety"><ShieldCheck /><span><strong>Reviewable by design</strong><small>Source is checked before export</small></span></div>
  </aside>
}

function ApprovalCard({
  part,
  onApprove,
  onReject,
}: {
  part: ToolPart
  onApprove: (id: string, approved: boolean) => void
  onReject: (id: string, approved: boolean) => void
}) {
  const destination = String(part.input?.destination ?? 'external destination')
  const summary = String(part.input?.summary ?? 'An external action is ready for review.')
  const approvalId = part.approval?.id
  const state = part.state

  return (
    <div className="approval-card" role="group" aria-label="External action approval required">
      <div className="approval-heading"><span className="approval-icon"><ShieldCheck /></span><div><strong>Approval required</strong><small>Review before anything is sent</small></div><span className="approval-tag">{destination}</span></div>
      <p>{summary}</p>
      {state === 'approval-requested' && approvalId ? (
        <div className="approval-actions">
          <button className="approve-button" onClick={() => onApprove(approvalId, true)}><Check /> Approve &amp; run</button>
          <button className="reject-button" onClick={() => onReject(approvalId, false)}>Reject</button>
        </div>
      ) : <div className="approval-status">{state === 'output-available' ? 'Approved. Connector setup is still required; nothing was sent.' : state === 'output-denied' ? 'Rejected. No action was taken.' : 'Waiting for approval response.'}</div>}
      <small className="approval-footnote">Approving will not bypass missing connector setup.</small>
    </div>
  )
}

function ArtifactStudio({
  open,
  onClose,
  messages,
  tab,
  onTab,
}: {
  open: boolean
  onClose: () => void
  messages: UIMessage[]
  tab: ArtifactTab
  onTab: (value: ArtifactTab) => void
}) {
  const latestArtifact = [...messages].reverse().flatMap((message) => message.parts).find((part) => part.type === 'tool-generateArtifact') as unknown as ToolPart | undefined
  const output = latestArtifact?.output as { title?: string; markdown?: string; kind?: string } | undefined
  const title = output?.title ?? 'Artifacts'
  const markdown = output?.markdown ?? ''

  const download = (extension: 'md' | 'json') => {
    const content = extension === 'md' ? markdown : JSON.stringify({ title, markdown, kind: output?.kind ?? 'draft' }, null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: extension === 'md' ? 'text/markdown' : 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `orbit-artifact.${extension}`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!open) return null
  return (
    <aside className="artifact-studio" aria-label="Artifact studio">
      <div className="studio-head"><div><div className="studio-eyebrow"><span className="live-dot" /> ARTIFACT STUDIO</div><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close artifact studio"><X /></button></div>
      <div className="studio-tabs" role="tablist" aria-label="Artifact views">
        {(['preview', 'source', 'export'] as ArtifactTab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'studio-tab selected' : 'studio-tab'} onClick={() => onTab(item)}>{item === 'preview' ? 'Live preview' : item === 'source' ? 'Source' : 'Export'}</button>)}
      </div>
      {tab === 'preview' && <div className="studio-content">
        {output?.markdown ? <article className="report-preview"><div className="report-topline"><FileText /><span>{output.kind === 'roadmap' ? 'ROADMAP' : 'DRAFT'}</span></div><h3>{title}</h3><p>{markdown.replace(/^#.*\n?/, '').split('\n').find((line) => line.trim())?.replace(/^[-#* ]+/, '') ?? 'Open the source tab to read the full draft.'}</p><button className="text-action" onClick={() => onTab('source')}>Read full draft <ArrowRight /></button></article> : <div className="artifact-empty-state"><span className="empty-project-mark"><FileText /></span><h3>No artifact yet</h3><p>Ask Orbit to draft a report or roadmap, and it will appear here.</p></div>}
        <div className="studio-footer"><span><span className="safe-dot" /> Drafts stay in this workspace</span>{output?.markdown && <button onClick={() => download('md')}><ArrowDownToLine /> Export</button>}</div>
      </div>}
      {tab === 'source' && <div className="studio-content">{output?.markdown ? <><div className="source-toolbar"><span><FileText /> {output.kind === 'roadmap' ? 'roadmap.md' : 'report.md'}</span><button onClick={() => navigator.clipboard?.writeText(markdown)}><Clipboard /> Copy</button></div><pre className="source-view">{markdown}</pre></> : <div className="artifact-empty-state"><span className="empty-project-mark"><FileText /></span><h3>No source yet</h3><p>Generated drafts will be available to read and copy here.</p></div>}</div>}
      {tab === 'export' && <div className="studio-content export-content">{output?.markdown ? <><div className="export-icon"><ArrowDownToLine /></div><h3>Take it with you</h3><p>Export the current draft for review or share it with your team.</p><button className="export-option" onClick={() => download('md')}><span><FileText /><span><strong>Markdown report</strong><small>Readable text, .md</small></span></span><ArrowRight /></button><button className="export-option" onClick={() => download('json')}><span><Code2 /><span><strong>Structured data</strong><small>JSON draft, .json</small></span></span><ArrowRight /></button></> : <div className="artifact-empty-state"><span className="empty-project-mark"><ArrowDownToLine /></span><h3>Nothing to export yet</h3><p>Draft an artifact first, then export it as Markdown or JSON.</p></div>}</div>}
    </aside>
  )
}

function ChannelsDialog({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const webhookUrl = typeof window === 'undefined' ? '/api/webhooks/chat' : `${window.location.origin}/api/webhooks/chat`
  const copyUrl = async () => {
    await navigator.clipboard?.writeText(webhookUrl)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="channels-dialog" role="dialog" aria-modal="true" aria-labelledby="channels-title">
      <div className="dialog-top"><div><span className="dialog-kicker">CHANNELS</span><h2 id="channels-title">Connect your workspace</h2></div><button className="icon-button" onClick={onClose} aria-label="Close channels dialog"><X /></button></div>
      <p className="dialog-intro">The generic inbound endpoint is protected by a shared bearer secret. Provider-native signatures and outbound delivery need their matching adapters and credentials.</p>
      <div className="channel-list">
        {[
          { icon: Bot, name: 'Web app', status: 'Built in', live: true },
          { icon: Activity, name: 'Slack', status: 'Setup required', live: false },
          { icon: AudioLines, name: 'Discord', status: 'Setup required', live: false },
          { icon: Globe2, name: 'Generic webhook', status: 'Secret required', live: false },
        ].map(({ icon: Icon, name, status, live }) => <div className="channel-line" key={name}><span className="channel-icon"><Icon /></span><span className="channel-name">{name}</span><span className={live ? 'channel-status connected' : 'channel-status'}><i />{status}</span></div>)}
      </div>
      <div className="webhook-box"><div className="webhook-label">GENERIC INBOUND URL</div><code>{webhookUrl}</code><button className="copy-url" onClick={copyUrl}>{copied ? <Check /> : <Clipboard />}{copied ? 'Copied' : 'Copy'}</button></div>
      <div className="test-payload"><div className="webhook-label">TEST PAYLOAD SHAPE</div><pre>{'{\n  "platform": "generic",\n  "conversationId": "demo-thread",\n  "message": "Summarize the latest update"\n}'}</pre></div>
      <div className="dialog-note"><ShieldCheck /> Requests require <code>Authorization: Bearer CHAT_WEBHOOK_SECRET</code>. No credentials are stored in the browser.</div>
      <button className="dialog-done" onClick={onClose}>Done</button>
    </section>
  </div>
}

function OpenRouterSettingsDialog({
  hasKey,
  selectedModel,
  models,
  catalogStatus,
  onClose,
  onSave,
  onRemove,
  onSelectModel,
  onLoadCatalog,
}: {
  hasKey: boolean
  selectedModel: string
  models: OpenRouterModel[]
  catalogStatus: 'idle' | 'loading' | 'loaded' | 'error'
  onClose: () => void
  onSave: (key: string) => void
  onRemove: () => void
  onSelectModel: (model: string, name: string) => void
  onLoadCatalog: () => void
}) {
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const validKey = draft.trim().length >= 20 && draft.trim().length <= 512 && !/\s/.test(draft.trim())
  const query = search.trim().toLocaleLowerCase()
  const filteredModels = models.filter((model) =>
    `${model.name} ${model.id} ${model.description}`.toLocaleLowerCase().includes(query),
  )
  const visibleModels = filteredModels.slice(0, 100)

  const selectModel = (model: string, name: string) => {
    if (!hasKey) return
    onSelectModel(model, name)
    onClose()
  }

  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="channels-dialog openrouter-dialog" role="dialog" aria-modal="true" aria-labelledby="openrouter-title">
      <div className="dialog-top"><div><span className="dialog-kicker">MODEL PROVIDER</span><h2 id="openrouter-title">OpenRouter models</h2></div><button className="icon-button" onClick={onClose} aria-label="Close OpenRouter settings"><X /></button></div>
      <p className="dialog-intro">Choose the free model router, let OpenRouter auto-select from its catalog, or search for a specific model. Your key stays in this tab&apos;s memory and is sent only with OpenRouter requests.</p>
      <form className="openrouter-key-form" onSubmit={(event) => { event.preventDefault(); if (validKey) { onSave(draft.trim()); setDraft('') } }}>
        <label className="openrouter-key-label" htmlFor="openrouter-api-key">OpenRouter API key</label>
        <input id="openrouter-api-key" className="openrouter-key-input" type="password" value={draft} onChange={(event) => setDraft(event.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-or-v1-…" aria-describedby="openrouter-key-help" />
        <small id="openrouter-key-help">Create or copy a key from openrouter.ai/keys. The key is not saved to the server or browser storage.</small>
        {hasKey && <div className="openrouter-key-status" role="status"><span className="connection-light" /> A key is active in this tab</div>}
        <div className="openrouter-key-actions"><button type="button" className="dialog-done dialog-secondary" onClick={onClose}>Cancel</button>{hasKey && <button type="button" className="dialog-done dialog-secondary" onClick={onRemove}>Remove key</button>}<button type="submit" className="dialog-done" disabled={!validKey}>{hasKey ? 'Replace key' : 'Save key'}</button></div>
      </form>
      <div className="openrouter-picker">
        <div className="openrouter-picker-heading"><strong>Routing mode</strong><span>{hasKey ? 'Applies to your next message' : 'Add a key to choose a model'}</span></div>
        <div className="openrouter-routing-options">
          <button type="button" className={selectedModel === 'openrouter/free' ? 'openrouter-route-option selected' : 'openrouter-route-option'} disabled={!hasKey} aria-pressed={selectedModel === 'openrouter/free'} onClick={() => selectModel('openrouter/free', MODEL_OPTIONS['openrouter/free'])}><strong>Free model router</strong><span>Automatically chooses an available free model</span></button>
          <button type="button" className={selectedModel === 'openrouter/auto' ? 'openrouter-route-option selected' : 'openrouter-route-option'} disabled={!hasKey} aria-pressed={selectedModel === 'openrouter/auto'} onClick={() => selectModel('openrouter/auto', MODEL_OPTIONS['openrouter/auto'])}><strong>OpenRouter Auto</strong><span>Routes across eligible models; costs depend on your account</span></button>
        </div>
        <label className="openrouter-search" htmlFor="openrouter-model-search"><Search /><input id="openrouter-model-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search all OpenRouter models" aria-label="Search all OpenRouter models" /></label>
        <div className="openrouter-catalog-summary" role="status">{catalogStatus === 'loading' ? 'Loading model catalog…' : catalogStatus === 'error' ? 'Catalog unavailable' : catalogStatus === 'idle' ? 'Load the live OpenRouter catalog to browse models' : `${filteredModels.length.toLocaleString()} models${query ? ' found' : ' available'}`}</div>
        <div className="openrouter-model-list" role="listbox" aria-label="OpenRouter models" aria-busy={catalogStatus === 'loading'}>
          {catalogStatus === 'idle' && <div className="openrouter-catalog-message"><button type="button" className="openrouter-load-button" onClick={onLoadCatalog}>Load model catalog</button></div>}
          {catalogStatus === 'loading' && <p className="openrouter-catalog-message">Loading OpenRouter&apos;s live catalog…</p>}
          {catalogStatus === 'error' && <p className="openrouter-catalog-message" role="alert">Could not load models. <button type="button" className="openrouter-retry-button" onClick={onLoadCatalog}>Retry</button></p>}
          {catalogStatus === 'loaded' && filteredModels.length === 0 && <p className="openrouter-catalog-message">No models match that search.</p>}
          {catalogStatus === 'loaded' && visibleModels.map((model) => <button type="button" role="option" aria-selected={selectedModel === model.id} className={selectedModel === model.id ? 'openrouter-model-option selected' : 'openrouter-model-option'} key={model.id} disabled={!hasKey} onClick={() => selectModel(model.id, model.name)}>
            <span className="openrouter-model-copy"><strong>{model.name}</strong><small>{model.id}</small></span>
            <span className={model.free ? 'openrouter-model-price free' : 'openrouter-model-price'}>{model.free ? 'Free' : Number.isFinite(Number(model.promptPrice)) && Number.isFinite(Number(model.completionPrice)) ? `$${(Number(model.promptPrice) * 1_000_000).toLocaleString(undefined, { maximumSignificantDigits: 3 })}/$${(Number(model.completionPrice) * 1_000_000).toLocaleString(undefined, { maximumSignificantDigits: 3 })} per M` : 'See pricing'}</span>
          </button>)}
          {filteredModels.length > 100 && <p className="openrouter-catalog-message">Showing the first 100 results. Refine your search to find another model.</p>}
        </div>
        <p className="openrouter-pricing-note">Prices show input/output cost per million tokens. Model prices and availability are set by OpenRouter and may change; check model details before sending requests.</p>
      </div>
      <div className="dialog-note"><ShieldCheck /> Use only a key you control. Model choice is sent with your request; the key is never stored on the server.</div>
    </section>
  </div>
}

export default function AgentWorkspace() {
  const [model, setModel] = useState<AgentModel>('anthropic/claude-sonnet-5.5')
  const [workspaceMode, setWorkspaceMode] = useState<'build' | 'assist'>('build')
  const [projectType, setProjectType] = useState<ProjectType>('website')
  const [input, setInput] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [artifactOpen, setArtifactOpen] = useState(true)
  const [artifactTab, setArtifactTab] = useState<ArtifactTab>('preview')
  const [channelDialog, setChannelDialog] = useState(false)
  const [openrouterDialog, setOpenrouterDialog] = useState(false)
  const [openrouterApiKey, setOpenrouterApiKey] = useState('')
  const [selectedModelName, setSelectedModelName] = useState('')
  const [openrouterModels, setOpenrouterModels] = useState<OpenRouterModel[]>([])
  const [openrouterCatalogStatus, setOpenrouterCatalogStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle')
  const [mobileSidebar, setMobileSidebar] = useState(false)
  const [dark, setDark] = useState(false)
  const [attachedName, setAttachedName] = useState('')
  const [attachedText, setAttachedText] = useState('')
  const [dragging, setDragging] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState('')
  const messageEnd = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const loadOpenrouterCatalog = useCallback(async () => {
    if (openrouterCatalogStatus === 'loading' || openrouterCatalogStatus === 'loaded') return
    setOpenrouterCatalogStatus('loading')
    try {
      const response = await fetch('/api/openrouter/models')
      if (!response.ok) throw new Error('Catalog request failed.')
      const result = await response.json() as { models?: unknown }
      if (!Array.isArray(result.models)) throw new Error('Catalog response was invalid.')
      setOpenrouterModels(result.models as OpenRouterModel[])
      setOpenrouterCatalogStatus('loaded')
    } catch {
      setOpenrouterCatalogStatus('error')
    }
  }, [openrouterCatalogStatus])
  const transport = useMemo(() => new DefaultChatTransport({
    api: '/api/chat',
    body: { model, mode: workspaceMode, projectType },
    headers: isOpenRouterModel(model) && openrouterApiKey ? { 'x-openrouter-api-key': openrouterApiKey } : undefined,
  }), [model, workspaceMode, projectType, openrouterApiKey])
  const {
    messages,
    sendMessage,
    setMessages,
    status,
    error,
    regenerate,
    addToolApprovalResponse,
    stop,
  } = useChat({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 850px)')
    const closeStudioOnMobile = () => {
      if (mobileViewport.matches) setArtifactOpen(false)
    }
    closeStudioOnMobile()
    mobileViewport.addEventListener('change', closeStudioOnMobile)
    return () => mobileViewport.removeEventListener('change', closeStudioOnMobile)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMessages([])
        setInput('')
        textareaRef.current?.focus()
        setMobileSidebar(false)
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '.') {
        event.preventDefault()
        setArtifactOpen((current) => !current)
      }
      if (event.key === 'Escape') {
        setChannelDialog(false)
        setOpenrouterDialog(false)
        setMobileSidebar(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setMessages])

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const startChat = useCallback((prompt: string) => {
    const content = attachedText ? `${prompt}\n\nAttached file: ${attachedName}\n\n${attachedText.slice(0, 20_000)}` : prompt
    sendMessage({ text: content })
    setInput('')
    setAttachedName('')
    setAttachedText('')
    setArtifactOpen(true)
  }, [attachedName, attachedText, sendMessage])

  const selectBuildIdea = (type: ProjectType, prompt: string) => {
    setWorkspaceMode('build')
    setProjectType(type)
    setInput(prompt)
    setMobileSidebar(false)
    setArtifactOpen(true)
    window.requestAnimationFrame(() => textareaRef.current?.focus())
  }

  const startBuild = useCallback((brief: string) => {
    const typeLabel = projectType === 'webApp' ? 'web app' : projectType
    startChat(`Build type: ${typeLabel}.\n\nProject brief:\n${brief}`)
  }, [projectType, startChat])

  const handleFile = (file?: File) => {
    if (!file) return
    if (file.size > 1_000_000) {
      setAttachedName('File too large — limit is 1 MB')
      setAttachedText('')
      return
    }
    setAttachedName(file.name)
    if (file.type.startsWith('text/') || /\.(csv|json|md|txt)$/i.test(file.name)) {
      const reader = new FileReader()
      reader.onload = () => setAttachedText(String(reader.result ?? ''))
      reader.readAsText(file)
    } else {
      setAttachedText(`File name: ${file.name}. This prototype only reads text, CSV, JSON, and Markdown files.`)
    }
  }

  const toggleVoice = () => {
    const browserWindow = window as Window & {
      SpeechRecognition?: new () => { lang: string; onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void }
      webkitSpeechRecognition?: new () => { lang: string; onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; onend: () => void; start: () => void }
    }
    const SpeechRecognition = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setVoiceNotice('Voice input is not supported in this browser.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.onresult = (event) => {
      setInput((current) => `${current}${event.results[0]?.[0]?.transcript ?? ''}`)
      setVoiceNotice('')
    }
    recognition.onerror = () => setVoiceNotice('Voice input could not start. Check microphone permissions.')
    recognition.onend = () => setVoiceNotice((current) => current === 'Listening…' ? '' : current)
    try {
      recognition.start()
      setVoiceNotice('Listening…')
    } catch {
      setVoiceNotice('Voice input could not start. Check microphone permissions.')
    }
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (status !== 'ready') return
    const text = input.trim() || (attachedText ? workspaceMode === 'build' ? 'Build a starter project using the attached file as supporting context.' : 'Analyze the attached file and summarize the useful details.' : '')
    if (text) {
      if (workspaceMode === 'build') startBuild(text)
      else startChat(text)
    }
  }

  const renderTool = (part: UIMessage['parts'][number], index: number) => {
    const toolPart = part as unknown as ToolPart
    if (!toolPart.type.startsWith('tool-')) return null
    if (['tool-planProjectBuild', 'tool-generateProjectFiles', 'tool-reviewProjectFiles'].includes(toolPart.type)) {
      const stage = toolPart.type === 'tool-planProjectBuild' ? 'Scope and plan' : toolPart.type === 'tool-generateProjectFiles' ? 'Generate starter files' : 'Run static review'
      const label = toolPart.state === 'output-available' ? 'Complete' : toolPart.state === 'output-error' ? 'Needs attention' : 'In progress'
      return <div key={toolPart.toolCallId ?? index} className={`pipeline-event ${toolPart.state === 'output-available' ? 'pipeline-event-done' : ''}`} role={toolPart.state === 'output-available' ? undefined : 'status'}><span className="pipeline-event-dot" /><span>{stage}</span><strong>{label}</strong></div>
    }
    if (toolPart.type === 'tool-triggerExternalAction') {
      return <ApprovalCard key={toolPart.toolCallId ?? index} part={toolPart} onApprove={(id, approved) => addToolApprovalResponse({ id, approved })} onReject={(id, approved) => addToolApprovalResponse({ id, approved })} />
    }
    const stateLabel = toolPart.state === 'output-available' ? 'Complete' : toolPart.state === 'output-error' ? 'Needs attention' : toolPart.state === 'approval-requested' ? 'Waiting for review' : 'Running'
    return <details key={toolPart.toolCallId ?? index} className="tool-step" open={toolPart.state === 'output-error'}>
      <summary><span className="tool-step-icon">{toolPart.type === 'tool-deepWebResearch' ? <Globe2 /> : toolPart.type === 'tool-executeSandboxCode' ? <TerminalSquare /> : <FileText />}</span><span className="tool-step-title">{getToolLabel(toolPart.type)}</span><span className="tool-step-status">{stateLabel}</span><ChevronRight className="tool-chevron" /></summary>
      {toolPart.input && <pre>{JSON.stringify(toolPart.input, null, 2)}</pre>}
      {toolPart.output !== undefined && <pre>{JSON.stringify(toolPart.output, null, 2) ?? ''}</pre>}
    </details>
  }

  return <main className="orbit-shell" onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={(event) => { if (event.target === event.currentTarget) setDragging(false) }} onDrop={(event) => { event.preventDefault(); setDragging(false); handleFile(event.dataTransfer.files[0]) }}>
    <SideBar collapsed={!sidebarOpen} mobileVisible={mobileSidebar} projectType={projectType} onProjectType={setProjectType} onToggle={() => setSidebarOpen((value) => !value)} onNewChat={() => { setMessages([]); setInput(''); setMobileSidebar(false) }} onChannels={() => setChannelDialog(true)} />
    {mobileSidebar && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileSidebar(false)} />}
    <section className="main-column">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileSidebar((value) => !value)}><Menu /></button><div className="breadcrumb"><span>Orbit</span><ChevronRight /><strong>{workspaceMode === 'build' ? 'Builder' : 'Assistant'}</strong></div><span className="topbar-divider" /><span className={`agent-presence ${status === 'streaming' || status === 'submitted' ? 'presence-working' : ''}`}><i />{status === 'streaming' || status === 'submitted' ? 'Working' : 'Ready'}</span></div><div className="topbar-right"><button className="topbar-button channel-top-button" onClick={() => setChannelDialog(true)}><span className="connection-light" /> Channels</button><button className="topbar-button ai-settings-button" onClick={() => setOpenrouterDialog(true)}><Settings2 /> AI settings</button><button className="icon-button theme-toggle" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark((value) => !value)}>{dark ? <Sun /> : <Moon />}</button><button className="icon-button help-button" aria-label="Help"><CircleHelp /></button></div></header>
      <div className="conversation-scroll">
        <div className="conversation-inner">
          <div className="conversation-heading"><div className="conversation-title-row"><div className="agent-avatar"><Sparkles /></div><div><h1>{messages.length ? workspaceMode === 'build' ? 'Build workspace' : 'Assistant workspace' : workspaceMode === 'build' ? 'What are you building?' : 'What would you like to work through?'}</h1><p>{messages.length ? workspaceMode === 'build' ? 'Plan it, generate a starter, then review the result.' : 'Research and analysis tools are available in assist mode.' : workspaceMode === 'build' ? 'Start with a brief. Orbit will shape the plan and build a real starter.' : 'Ask for research, data analysis, or a project roadmap.'}</p></div></div><button className="conversation-menu icon-button" aria-label="Conversation options"><MoreHorizontal /></button></div>
          {!messages.length ? <>
            {workspaceMode === 'build' ? <>
              <div className="starter-grid build-idea-grid">{buildIdeas.map(({ icon: Icon, type, label, detail, prompt }) => <button key={type} className="starter-card build-idea-card" onClick={() => selectBuildIdea(type, prompt)} aria-label={`Use starter brief: ${label}`}><span className="starter-icon"><Icon /></span><span className="starter-copy"><span className="starter-label">{label}</span><small>{detail}</small></span><ArrowRight className="starter-arrow" /></button>)}</div>
            </> : <>
              <div className="starter-grid">{assistPrompts.map(({ icon: Icon, label, prompt }) => <button key={label} className="starter-card" onClick={() => startChat(prompt)}><span className="starter-icon"><Icon /></span><span className="starter-label">{label}</span><ArrowRight className="starter-arrow" /></button>)}</div>
              <div className="capability-line"><span>ASSIST MODE</span><div><span><Globe2 /> Research drafts</span><span><BarChart3 /> CSV analysis</span><span><FileText /> Roadmaps</span></div></div>
            </>}
          </> : <div className="message-list">
            {messages.map((message) => <article className={message.role === 'user' ? 'message message-user' : 'message message-assistant'} key={message.id}>
              {message.role === 'assistant' && <div className="message-avatar"><Sparkles /></div>}
              <div className="message-body"><div className="message-meta"><strong>{message.role === 'user' ? 'You' : 'Orbit'}</strong><span>{message.role === 'user' ? 'Just now' : 'Agent response'}</span></div>
                {message.parts.map((part, index) => {
                  const text = readText(part)
                  return text ? <div className="message-text" key={`text-${index}`}>{text}</div> : renderTool(part, index)
                })}
              </div>
            </article>)}
            {status === 'submitted' && <div className="thinking-row"><span className="thinking-orb"><Sparkles /></span><div><strong>Orbit is thinking</strong><span>Choosing the right next step…</span></div><span className="thinking-dots"><i /><i /><i /></span></div>}
            {error && <div className="error-note" role="alert"><span>{error.message.includes('AI Gateway billing setup') ? 'AI Gateway billing is required for this Vercel team. Update team billing, then retry.' : 'The agent could not complete this request. Check AI Gateway setup and try again.'}</span><button type="button" onClick={() => regenerate()}>Retry</button></div>}
            <div ref={messageEnd} />
          </div>}
          <div className="composer-wrap">
            {attachedName && <div className="attached-file"><Paperclip /><span>{attachedName}</span><button aria-label="Remove attachment" onClick={() => { setAttachedName(''); setAttachedText('') }}><X /></button></div>}
            {voiceNotice && <p className="voice-notice" role="status">{voiceNotice}</p>}
            <form className={dragging ? 'composer composer-dragging' : 'composer'} onSubmit={submit}>
              <div className="composer-mode-row"><div className="workspace-mode-tabs" role="group" aria-label="Choose workspace mode"><button type="button" className={workspaceMode === 'build' ? 'mode-tab active' : 'mode-tab'} aria-pressed={workspaceMode === 'build'} onClick={() => setWorkspaceMode('build')}><Code2 /> Build</button><button type="button" className={workspaceMode === 'assist' ? 'mode-tab active' : 'mode-tab'} aria-pressed={workspaceMode === 'assist'} onClick={() => setWorkspaceMode('assist')}><Sparkles /> Assist</button></div>{workspaceMode === 'build' && <div className="build-target-tabs" role="group" aria-label="Choose project type">{([{ value: 'website', label: 'Website' }, { value: 'webApp', label: 'Web app' }, { value: 'game', label: 'Game' }] as const).map(({ value, label }) => <button key={value} type="button" className={projectType === value ? 'target-tab active' : 'target-tab'} aria-pressed={projectType === value} onClick={() => setProjectType(value)}>{label}</button>)}</div>}</div>
              <textarea ref={textareaRef} value={input} onChange={(event) => { setInput(event.target.value); event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 180)}px` }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} placeholder={dragging ? 'Drop a file to attach' : workspaceMode === 'build' ? 'Describe the website, app, or game you want to build…' : 'Ask Orbit anything…'} aria-label={workspaceMode === 'build' ? 'Describe the project to build' : 'Message Orbit'} rows={1} />
              <div className="composer-controls"><div className="composer-left"><label className="composer-tool" aria-label="Attach a file" suppressHydrationWarning><Paperclip /><input type="file" accept=".csv,.json,.md,.txt,text/*" onChange={(event) => handleFile(event.target.files?.[0])} /></label><button type="button" className="composer-tool voice-button" onClick={toggleVoice} aria-label="Use voice input"><AudioLines /></button><span className="composer-divider" /><label className="model-select" suppressHydrationWarning><span>{MODEL_OPTIONS[model as keyof typeof MODEL_OPTIONS] ?? (selectedModelName || model)}</span><ChevronDown /><select aria-label="Model" value={model} onChange={(event) => { const nextModel = event.target.value as AgentModel; setModel(nextModel); setSelectedModelName(''); if (isOpenRouterModel(nextModel)) { setOpenrouterDialog(true); void loadOpenrouterCatalog() } }}>{!MODEL_OPTIONS[model as keyof typeof MODEL_OPTIONS] && <option value={model}>{selectedModelName || model}</option>}{Object.entries(MODEL_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><div className="composer-right">{status === 'streaming' || status === 'submitted' ? <button type="button" className="send-button stop-button" onClick={stop} aria-label="Stop response"><X /></button> : <button type="submit" className="send-button" disabled={!input.trim() && !attachedText} aria-label="Send message"><Send /></button>}</div></div>
            </form>
            <div className="composer-footnote"><span>{workspaceMode === 'build' ? 'Generated code is untrusted. Review it before running.' : 'Orbit can make mistakes. Review before sharing.'}</span><span><Command /> + <span>.</span> {workspaceMode === 'build' ? 'Build studio' : 'Artifact studio'}</span></div>
          </div>
        </div>
      </div>
    </section>
    {workspaceMode === 'build' ? <BuildStudio open={artifactOpen} onClose={() => setArtifactOpen(false)} messages={messages} status={status} projectType={projectType} error={error} /> : <ArtifactStudio open={artifactOpen} onClose={() => setArtifactOpen(false)} messages={messages} tab={artifactTab} onTab={setArtifactTab} />}
    {!artifactOpen && <button className="reopen-studio" onClick={() => setArtifactOpen(true)}>{workspaceMode === 'build' ? <FolderCode /> : <FileText />}{workspaceMode === 'build' ? 'Build studio' : 'Artifact studio'} <ChevronRight /></button>}
    {channelDialog && <ChannelsDialog onClose={() => setChannelDialog(false)} />}
    {openrouterDialog && <OpenRouterSettingsDialog hasKey={Boolean(openrouterApiKey)} selectedModel={model} models={openrouterModels} catalogStatus={openrouterCatalogStatus} onLoadCatalog={() => void loadOpenrouterCatalog()} onClose={() => setOpenrouterDialog(false)} onSave={setOpenrouterApiKey} onSelectModel={(nextModel, name) => { setModel(nextModel); setSelectedModelName(name) }} onRemove={() => { setOpenrouterApiKey(''); setModel('anthropic/claude-sonnet-5.5'); setSelectedModelName(''); setOpenrouterDialog(false) }} />}
  </main>
}
