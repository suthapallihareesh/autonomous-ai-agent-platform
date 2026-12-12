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
  Globe2,
  Menu,
  Moon,
  MoreHorizontal,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  TerminalSquare,
  X,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MODEL_OPTIONS, type AgentModel } from '@/lib/agent-models'

const historyItems = [
  { id: 'launch', title: 'Q3 launch research brief', time: 'Today', pinned: true },
  { id: 'forecast', title: 'Revenue forecast analysis', time: 'Yesterday', pinned: false },
  { id: 'support', title: 'Support inbox workflow', time: 'Mon', pinned: false },
  { id: 'product', title: 'Product feedback synthesis', time: 'Last week', pinned: false },
]

const sampleData = [
  { day: 'Mon', value: 24 },
  { day: 'Tue', value: 31 },
  { day: 'Wed', value: 28 },
  { day: 'Thu', value: 42 },
  { day: 'Fri', value: 36 },
  { day: 'Sat', value: 51 },
  { day: 'Sun', value: 46 },
]

const starterPrompts = [
  { icon: Globe2, label: 'Research a topic', prompt: 'Research the current best practices for building reliable AI agents and draft a concise brief with sources.' },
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
  onToggle,
  onNewChat,
  onChannels,
  query,
  onQuery,
}: {
  collapsed: boolean
  mobileVisible: boolean
  onToggle: () => void
  onNewChat: () => void
  onChannels: () => void
  query: string
  onQuery: (value: string) => void
}) {
  const [pinned, setPinned] = useState<string[]>(['launch'])
  const visibleHistory = historyItems.filter((item) => item.title.toLowerCase().includes(query.toLowerCase()))
  if (collapsed) {
    return (
      <aside className="sidebar sidebar-collapsed">
        <button className="icon-button" onClick={onToggle} aria-label="Expand sidebar"><ArrowRight /></button>
        <button className="icon-button new-icon" onClick={onNewChat} aria-label="New conversation"><Plus /></button>
        <div className="sidebar-spacer" />
        <div className="avatar-mini" aria-label="Workspace profile">O</div>
      </aside>
    )
  }

  return (
      <aside className={`sidebar ${mobileVisible ? 'mobile-visible' : ''}`}>

      <div className="brand-row">
        <div className="brand-mark"><Sparkles /></div>
        <span className="brand-name">orbit</span>
        <button className="icon-button sidebar-toggle" onClick={onToggle} aria-label="Collapse sidebar"><ArrowLeft /></button>
      </div>
      <button className="workspace-switcher" aria-label="Switch workspace">
        <span className="workspace-avatar">N</span>
        <span className="workspace-copy"><strong>Northstar Studio</strong><small>Free workspace</small></span>
        <ChevronDown className="tiny-icon" />
      </button>
      <button className="new-chat-button" onClick={onNewChat}><Plus /> New conversation <span className="shortcut">⌘ K</span></button>
      <label className="history-search">
        <Search />
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" />
        <span className="search-key">⌘ K</span>
      </label>
      <div className="sidebar-label">WORKSPACE</div>
      <button className="nav-row active"><Activity /> Agent workspace <span className="nav-dot" /></button>
      <button className="nav-row" onClick={onChannels}><FileText /> Channels <span className="nav-count">4</span></button>
      <div className="history-head"><span className="sidebar-label">RECENT</span><button className="icon-button tiny" aria-label="More history options"><MoreHorizontal /></button></div>
      <div className="history-list">
        {visibleHistory.map((item) => (
          <button key={item.id} className="history-item" onClick={onNewChat}>
            <span className="history-title">{item.title}</span>
            {pinned.includes(item.id) ? <Pin className="pin-icon" /> : <span className="history-time">{item.time}</span>}
            <span className="pin-action" onClick={(event) => { event.stopPropagation(); setPinned((items) => items.includes(item.id) ? items.filter((id) => id !== item.id) : [...items, item.id]) }} aria-label={pinned.includes(item.id) ? 'Unpin conversation' : 'Pin conversation'}><Pin /></span>
          </button>
        ))}
        {!visibleHistory.length && <p className="empty-search">No conversations found.</p>}
      </div>
      <div className="sidebar-spacer" />
      <div className="usage-card">
        <div className="usage-top"><span>Monthly usage</span><span>68%</span></div>
        <div className="usage-track"><span /></div>
        <small>2,040 of 3,000 steps used</small>
      </div>
      <button className="profile-row"><span className="profile-avatar">AS</span><span className="profile-copy"><strong>Alex Morgan</strong><small>Personal account</small></span><MoreHorizontal className="tiny-icon" /></button>
    </aside>
  )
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
  const title = output?.title ?? 'Weekly activity overview'
  const markdown = output?.markdown ?? '# Weekly activity overview\n\nA focused snapshot of the signals that matter this week.\n\n## Key takeaways\n- Engagement rose steadily toward the weekend.\n- Thursday and Saturday were the strongest days.\n- The next step is to compare this pattern against the previous week.'

  const download = (extension: 'md' | 'json') => {
    const content = extension === 'md' ? markdown : JSON.stringify({ title, markdown, series: sampleData }, null, 2)
    const url = URL.createObjectURL(new Blob([content], { type: extension === 'md' ? 'text/markdown' : 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `orbit-artifact.${extension}`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (!open) return null
  return (
    <aside className="artifact-studio" aria-label="Artifact studio">
      <div className="studio-head"><div><div className="studio-eyebrow"><span className="live-dot" /> ARTIFACT STUDIO</div><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close artifact studio"><X /></button></div>
      <div className="studio-tabs" role="tablist" aria-label="Artifact views">
        {(['preview', 'source', 'export'] as ArtifactTab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'studio-tab selected' : 'studio-tab'} onClick={() => onTab(item)}>{item === 'preview' ? 'Live preview' : item === 'source' ? 'Source' : 'Export'}</button>)}
      </div>
      {tab === 'preview' && <div className="studio-content">
        <div className="artifact-meta"><span className="artifact-type"><BarChart3 /> DATA SNAPSHOT</span><span>Updated just now</span></div>
        <div className="chart-panel"><div className="chart-title"><div><span>Activity index</span><strong>37.8 <small>+12.4%</small></strong></div><button className="period-select">This week <ChevronDown /></button></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={sampleData} margin={{ top: 10, right: 4, left: -24, bottom: 0 }}><defs><linearGradient id="orbitArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-accent)" stopOpacity={0.2} /><stop offset="95%" stopColor="var(--chart-accent)" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 4" /><XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} /><Tooltip contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--foreground)' }} /><Area type="monotone" dataKey="value" stroke="var(--chart-accent)" strokeWidth={2.5} fill="url(#orbitArea)" /></AreaChart></ResponsiveContainer></div>
        </div>
        <article className="report-preview"><div className="report-topline"><FileText /><span>SUMMARY</span><span className="report-draft">DRAFT</span></div><h3>{output?.kind === 'roadmap' ? 'A practical path forward' : 'What stands out'}</h3><p>{output?.markdown ? markdown.replace(/^#.*\n?/, '').split('\n').find((line) => line.trim())?.replace(/^[-#* ]+/, '') : 'Engagement climbed through the week, with two clear moments of momentum worth a closer look.'}</p><button className="text-action" onClick={() => onTab('source')}>Read full report <ArrowRight /></button></article>
        <div className="studio-footer"><span><span className="safe-dot" /> Private to this workspace</span><button onClick={() => download('md')}><ArrowDownToLine /> Export</button></div>
      </div>}
      {tab === 'source' && <div className="studio-content"><div className="source-toolbar"><span><FileText /> {output?.kind === 'roadmap' ? 'roadmap.md' : 'report.md'}</span><button onClick={() => navigator.clipboard?.writeText(markdown)}><Clipboard /> Copy</button></div><pre className="source-view">{markdown}</pre></div>}
      {tab === 'export' && <div className="studio-content export-content"><div className="export-icon"><ArrowDownToLine /></div><h3>Take it with you</h3><p>Export the current draft for review or share it with your team.</p><button className="export-option" onClick={() => download('md')}><span><FileText /><span><strong>Markdown report</strong><small>Readable text, .md</small></span></span><ArrowRight /></button><button className="export-option" onClick={() => download('json')}><span><Code2 /><span><strong>Structured data</strong><small>JSON with chart series</small></span></span><ArrowRight /></button></div>}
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
          { icon: Bot, name: 'Web app', status: 'Connected', live: true },
          { icon: Activity, name: 'Slack', status: 'Setup required', live: false },
          { icon: AudioLines, name: 'Discord', status: 'Setup required', live: false },
          { icon: Globe2, name: 'Generic webhook', status: 'Endpoint ready', live: true },
        ].map(({ icon: Icon, name, status, live }) => <div className="channel-line" key={name}><span className="channel-icon"><Icon /></span><span className="channel-name">{name}</span><span className={live ? 'channel-status connected' : 'channel-status'}><i />{status}</span></div>)}
      </div>
      <div className="webhook-box"><div className="webhook-label">GENERIC INBOUND URL</div><code>{webhookUrl}</code><button className="copy-url" onClick={copyUrl}>{copied ? <Check /> : <Clipboard />}{copied ? 'Copied' : 'Copy'}</button></div>
      <div className="test-payload"><div className="webhook-label">TEST PAYLOAD SHAPE</div><pre>{'{\n  "platform": "generic",\n  "conversationId": "demo-thread",\n  "message": "Summarize the latest update"\n}'}</pre></div>
      <div className="dialog-note"><ShieldCheck /> Requests require <code>Authorization: Bearer CHAT_WEBHOOK_SECRET</code>. No credentials are stored in the browser.</div>
      <button className="dialog-done" onClick={onClose}>Done</button>
    </section>
  </div>
}

export default function AgentWorkspace() {
  const [model, setModel] = useState<AgentModel>('anthropic/claude-sonnet-4.5')
  const [input, setInput] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [artifactOpen, setArtifactOpen] = useState(true)
  const [artifactTab, setArtifactTab] = useState<ArtifactTab>('preview')
  const [channelDialog, setChannelDialog] = useState(false)
  const [mobileSidebar, setMobileSidebar] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [dark, setDark] = useState(false)
  const [attachedName, setAttachedName] = useState('')
  const [attachedText, setAttachedText] = useState('')
  const [dragging, setDragging] = useState(false)
  const messageEnd = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const transport = useMemo(() => new DefaultChatTransport({ api: '/api/chat', body: { model } }), [model])
  const {
    messages,
    sendMessage,
    setMessages,
    status,
    error,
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
    const SpeechRecognition = (window as Window & { SpeechRecognition?: new () => { lang: string; onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; start: () => void } }).SpeechRecognition
    if (!SpeechRecognition) {
      setInput((current) => current ? `${current} ` : 'Voice input is not available in this browser.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.onresult = (event) => setInput((current) => `${current}${event.results[0]?.[0]?.transcript ?? ''}`)
    recognition.onerror = () => setInput((current) => current)
    recognition.start()
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (status !== 'ready') return
    const text = input.trim()
    if (text) startChat(text)
  }

  const renderTool = (part: UIMessage['parts'][number], index: number) => {
    const toolPart = part as unknown as ToolPart
    if (!toolPart.type.startsWith('tool-')) return null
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
    <SideBar collapsed={!sidebarOpen} mobileVisible={mobileSidebar} onToggle={() => setSidebarOpen((value) => !value)} onNewChat={() => { setMessages([]); setInput(''); setMobileSidebar(false) }} onChannels={() => setChannelDialog(true)} query={searchQuery} onQuery={setSearchQuery} />
    {mobileSidebar && <div className="mobile-scrim" onClick={() => setMobileSidebar(false)} />}
    <section className="main-column">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileSidebar((value) => !value)}><Menu /></button><div className="breadcrumb"><span>Workspace</span><ChevronRight /><strong>Agent</strong></div><span className="topbar-divider" /><span className="agent-presence"><i /> Ready</span></div><div className="topbar-right"><button className="topbar-button channel-top-button" onClick={() => setChannelDialog(true)}><span className="connection-light" /> Channels</button><button className="icon-button theme-toggle" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark((value) => !value)}>{dark ? <Sun /> : <Moon />}</button><button className="icon-button help-button" aria-label="Help"><CircleHelp /></button></div></header>
      <div className="setup-banner"><span className="banner-icon"><Settings2 /></span><div><strong>Demo mode is active for external connectors</strong><span>Live AI uses Vercel AI Gateway. Add <code>SLACK_BOT_TOKEN</code> and <code>SANDBOX_API_KEY</code> only when wiring real providers.</span></div><button onClick={() => setChannelDialog(true)}>Setup guide <ArrowRight /></button><button className="banner-close" aria-label="Dismiss setup notice" onClick={(event) => event.currentTarget.parentElement?.remove()}><X /></button></div>
      <div className="conversation-scroll">
        <div className="conversation-inner">
          <div className="conversation-heading"><div className="conversation-title-row"><div className="agent-avatar"><Sparkles /></div><div><h1>{messages.length ? 'Agent workspace' : 'Good morning, Alex'}</h1><p>{messages.length ? 'A shared space to think, research, and make progress.' : 'What would you like to work through today?'}</p></div></div><button className="conversation-menu icon-button" aria-label="Conversation options"><MoreHorizontal /></button></div>
          {!messages.length ? <>
            <div className="starter-grid">{starterPrompts.map(({ icon: Icon, label, prompt }) => <button key={label} className="starter-card" onClick={() => startChat(prompt)}><span className="starter-icon"><Icon /></span><span className="starter-label">{label}</span><ArrowRight className="starter-arrow" /></button>)}</div>
            <div className="capability-line"><span>READY WHEN YOU ARE</span><div><span><Globe2 /> Web research</span><span><BarChart3 /> Data analysis</span><span><FileText /> Artifact drafts</span></div></div>
            <section className="recent-section"><div className="section-head"><h2>Pick up where you left off</h2><button onClick={() => setSidebarOpen(true)}>All conversations <ArrowRight /></button></div><div className="recent-grid">{historyItems.slice(0, 3).map((item, index) => <button className="recent-card" key={item.id} onClick={() => startChat(`Continue this thread: ${item.title}`)}><span className="recent-card-icon">{index === 0 ? <Globe2 /> : index === 1 ? <BarChart3 /> : <Activity />}</span><strong>{item.title}</strong><span>{item.time} <ArrowRight /></span></button>)}</div></section>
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
            {error && <div className="error-note" role="alert">The agent could not complete this request. Check AI Gateway setup and try again.</div>}
            <div ref={messageEnd} />
          </div>}
          <div className="composer-wrap">
            {attachedName && <div className="attached-file"><Paperclip /><span>{attachedName}</span><button aria-label="Remove attachment" onClick={() => { setAttachedName(''); setAttachedText('') }}><X /></button></div>}
            <form className={dragging ? 'composer composer-dragging' : 'composer'} onSubmit={submit}>
              <textarea ref={textareaRef} value={input} onChange={(event) => { setInput(event.target.value); event.currentTarget.style.height = 'auto'; event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 180)}px` }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} placeholder={dragging ? 'Drop a file to attach' : 'Ask Orbit anything…'} aria-label="Message Orbit" rows={1} />
              <div className="composer-controls"><div className="composer-left"><label className="composer-tool" aria-label="Attach a file" suppressHydrationWarning><Paperclip /><input type="file" accept=".csv,.json,.md,.txt,text/*" onChange={(event) => handleFile(event.target.files?.[0])} /></label><button type="button" className="composer-tool voice-button" onClick={toggleVoice} aria-label="Use voice input"><AudioLines /></button><span className="composer-divider" /><label className="model-select" suppressHydrationWarning><span>{MODEL_OPTIONS[model]}</span><ChevronDown /><select aria-label="Model" value={model} onChange={(event) => setModel(event.target.value as AgentModel)}>{Object.entries(MODEL_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div><div className="composer-right">{status === 'streaming' || status === 'submitted' ? <button type="button" className="send-button stop-button" onClick={stop} aria-label="Stop response"><X /></button> : <button type="submit" className="send-button" disabled={!input.trim() && !attachedText} aria-label="Send message"><Send /></button>}</div></div>
            </form>
            <div className="composer-footnote"><span>Orbit can make mistakes. Review before sharing.</span><span><Command /> + <span>.</span> Artifact studio</span></div>
          </div>
        </div>
      </div>
    </section>
    <ArtifactStudio open={artifactOpen} onClose={() => setArtifactOpen(false)} messages={messages} tab={artifactTab} onTab={setArtifactTab} />
    {!artifactOpen && <button className="reopen-studio" onClick={() => setArtifactOpen(true)}><FileText /> Artifact studio <ChevronRight /></button>}
    {channelDialog && <ChannelsDialog onClose={() => setChannelDialog(false)} />}
  </main>
}
