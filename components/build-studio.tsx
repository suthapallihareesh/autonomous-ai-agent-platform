'use client'

import { useMemo, useState } from 'react'
import type { UIMessage } from 'ai'
import { strToU8, zipSync } from 'fflate'
import { ArrowDownToLine, Check, ChevronRight, Clipboard, Code2, Eye, FileCheck2, FileText, FolderCode, LoaderCircle, Play, ShieldCheck, Sparkles, X } from 'lucide-react'
import type { ProjectFile, ProjectPlan, ProjectReview, ProjectType } from '@/lib/build-contract'

type BuildToolPart = {
  type: string
  state?: string
  toolCallId?: string
  input?: Record<string, unknown>
  output?: unknown
  errorText?: string
}

type BuildRun = {
  planPart?: BuildToolPart
  filesPart?: BuildToolPart
  reviewPart?: BuildToolPart
  plan?: ProjectPlan
  files?: ProjectFile[]
  review?: ProjectReview
}

type StudioTab = 'preview' | 'plan' | 'files'

const projectTypeLabels: Record<ProjectType, string> = {
  website: 'Website',
  webApp: 'Web app',
  game: 'Game',
}

const pipelineSteps = [
  { key: 'planPart', title: 'Plan', detail: 'Scope, structure, and acceptance criteria', icon: Sparkles },
  { key: 'filesPart', title: 'Build', detail: 'Generate a portable browser project', icon: Code2 },
  { key: 'reviewPart', title: 'Review', detail: 'Check files without executing them', icon: FileCheck2 },
] as const

function latestBuildRun(messages: UIMessage[]): BuildRun {
  const run: BuildRun = {}
  for (const message of messages) {
    for (const rawPart of message.parts) {
      const part = rawPart as unknown as BuildToolPart
      if (part.type === 'tool-planProjectBuild') {
        run.planPart = part
        run.filesPart = undefined
        run.reviewPart = undefined
        run.plan = part.output as ProjectPlan | undefined
        run.files = undefined
        run.review = undefined
      } else if (part.type === 'tool-generateProjectFiles' && run.planPart) {
        run.filesPart = part
        run.files = (part.output as { files?: ProjectFile[] } | undefined)?.files
      } else if (part.type === 'tool-reviewProjectFiles' && run.planPart) {
        run.reviewPart = part
        run.review = part.output as ProjectReview | undefined
      }
    }
  }
  return run
}

function makePreviewDocument(files: ProjectFile[], nonce: string) {
  const fileMap = new Map(files.map((file) => [file.path, file.content]))
  const stylesheet = (fileMap.get('styles.css') ?? '').replace(/<\/style/gi, '<\\/style')
  const script = (fileMap.get('app.js') ?? '').replace(/<\/script/gi, '<\\/script')
  let html = fileMap.get('index.html') ?? '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Project preview</title></head><body></body></html>'
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
  html = html.replace(/<link\b[^>]*>/gi, (tag) => /stylesheet/i.test(tag) ? '' : tag)
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; navigate-to 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'`
  const headInsert = `<meta http-equiv="Content-Security-Policy" content="${policy}"><style>${stylesheet}</style>`
  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (head) => `${head}${headInsert}`)
  } else {
    html = `<!doctype html><html><head>${headInsert}</head><body>${html}</body></html>`
  }
  const scriptTag = `<script nonce="${nonce}">${script}</script>`
  if (/<\/body\s*>/i.test(html)) return html.replace(/<\/body\s*>/i, `${scriptTag}</body>`)
  return `${html}${scriptTag}`
}

function downloadBundle(plan: ProjectPlan, files: ProjectFile[]) {
  const safeName = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'orbit-project'
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) entries[`${safeName}/${file.path}`] = strToU8(file.content)
  entries[`${safeName}/BUILD-PLAN.md`] = strToU8(`# ${plan.title}\n\n${plan.summary}\n\n## Design direction\n${plan.designDirection}\n\n## Milestones\n${plan.milestones.map((step) => `- **${step.title}** — ${step.detail}\n  - Acceptance: ${step.acceptance}`).join('\n')}\n\n## Review note\nThis AI-generated starter was statically reviewed, not executed or production-tested. Review source before running it.\n`)
  const blob = new Blob([zipSync(entries)], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${safeName}.zip`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function BuildStudio({ open, onClose, messages, status, projectType: selectedProjectType, error }: {
  open: boolean
  onClose: () => void
  messages: UIMessage[]
  status: string
  projectType: ProjectType
  error?: Error
}) {
  const [tab, setTab] = useState<StudioTab>('preview')
  const [selectedFile, setSelectedFile] = useState('index.html')
  const [previewFor, setPreviewFor] = useState<string | null>(null)
  const run = useMemo(() => latestBuildRun(messages), [messages])
  const files = run.files ?? []
  const activeFile = files.find((file) => file.path === selectedFile) ?? files[0]
  const busy = status === 'submitted' || status === 'streaming'
  const projectType = run.plan?.projectType ?? selectedProjectType
  const currentTitle = run.plan?.title ?? (busy ? 'Preparing your build' : 'Your build workspace')
  const previewNonce = useMemo(() => typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().replace(/-/g, '') : 'orbit-preview', [run.filesPart?.toolCallId])
  const previewDocument = useMemo(() => files.length ? makePreviewDocument(files, previewNonce) : '', [files, previewNonce])
  const previewRunning = previewFor === previewNonce
  const nextPipelineIndex = run.planPart?.state !== 'output-available' ? 0 : run.filesPart?.state !== 'output-available' ? 1 : run.reviewPart?.state !== 'output-available' ? 2 : 3

  if (!open) return null

  const copyFile = async () => {
    if (!activeFile) return
    await navigator.clipboard?.writeText(activeFile.content)
  }

  const phaseState = (part?: BuildToolPart) => {
    if (!part) return 'upcoming'
    if (part.state === 'output-available') return 'complete'
    if (part.state === 'output-error') return 'error'
    return 'active'
  }

  return <aside className="artifact-studio build-studio" aria-label="Build studio">
    <div className="studio-head build-studio-head">
      <div>
        <div className="studio-eyebrow"><span className="live-dot" /> BUILD STUDIO</div>
        <h2 title={currentTitle}>{currentTitle}</h2>
      </div>
      <div className="studio-head-actions">
        {run.plan && files.length > 0 && <button className="studio-download" onClick={() => downloadBundle(run.plan!, files)} aria-label="Download project ZIP"><ArrowDownToLine /> <span>Export</span></button>}
        <button className="icon-button" onClick={onClose} aria-label="Close build studio"><X /></button>
      </div>
    </div>
    <div className="studio-tabs" role="tablist" aria-label="Build output views">
      {(['preview', 'plan', 'files'] as StudioTab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'studio-tab selected' : 'studio-tab'} onClick={() => setTab(item)}>{item === 'preview' ? 'Preview' : item === 'plan' ? 'Plan' : `Files${files.length ? ` · ${files.length}` : ''}`}</button>)}
    </div>
    {tab === 'preview' && <div className="studio-content build-studio-content">
      <section className="pipeline-card" aria-label="Build pipeline">
        <div className="pipeline-card-head"><div><span className="section-kicker">BUILD PIPELINE</span><strong>{busy ? 'Working through your brief' : run.review?.overall === 'passed' ? 'Build pass complete' : run.review ? 'Review needs attention' : error ? 'Build needs attention' : 'Ready for a brief'}</strong></div><span className={`pipeline-state ${busy ? 'is-running' : run.review?.overall === 'passed' ? 'is-ready' : error ? 'is-error' : ''}`}>{busy ? <LoaderCircle /> : run.review?.overall === 'passed' ? <Check /> : <span className="pipeline-state-dot" />}{busy ? 'Active' : run.review?.overall === 'passed' ? 'Ready' : error ? 'Action needed' : run.review ? 'Review' : 'Idle'}</span></div>
        <ol className="pipeline-list">
          {pipelineSteps.map(({ key, title, detail, icon: Icon }, index) => {
            const part = run[key]
            const state = part ? phaseState(part) : busy && index === nextPipelineIndex ? 'active' : error && index === nextPipelineIndex ? 'error' : 'upcoming'
            return <li key={key} className={`pipeline-step step-${state}`}>
              <span className="pipeline-step-icon">{state === 'complete' ? <Check /> : state === 'active' ? <LoaderCircle /> : <Icon />}</span>
              <span className="pipeline-step-copy"><strong>{title}</strong><small>{detail}</small></span>
              <span className="pipeline-step-label">{state === 'complete' ? 'Done' : state === 'active' ? 'In progress' : state === 'error' ? 'Failed' : index === 0 ? 'Next' : 'Queued'}</span>
            </li>
          })}
          <li className={`pipeline-step ${files.length ? 'step-complete' : 'step-upcoming'}`}>
            <span className="pipeline-step-icon">{files.length ? <Eye /> : <FolderCode />}</span>
            <span className="pipeline-step-copy"><strong>Preview &amp; export</strong><small>Run in an isolated, network-blocked frame</small></span>
            <span className="pipeline-step-label">{files.length ? 'Available' : 'Queued'}</span>
          </li>
        </ol>
      </section>
      {files.length ? <>
        <div className="preview-toolbar"><div><span className="preview-live-dot" /><span>ISOLATED PREVIEW</span></div>{previewRunning ? <button onClick={() => setPreviewFor(null)}>Stop preview</button> : <span>Network disabled</span>}</div>
        {previewRunning ? <div className="project-preview-frame"><iframe key={previewNonce} title={`${currentTitle} isolated preview`} sandbox="allow-scripts" srcDoc={previewDocument} /></div> : <div className="preview-launch">
          <span className="preview-launch-icon"><Eye /></span><strong>{currentTitle}</strong><p>Generated code runs only after you start the preview. It is isolated from this app and cannot make network requests.</p><button onClick={() => setPreviewFor(previewNonce)}><Play /> Run isolated preview</button>
        </div>}
        <div className="review-summary"><span className={run.review?.overall === 'passed' ? 'review-icon review-passed' : 'review-icon'}>{run.review?.overall === 'passed' ? <ShieldCheck /> : <FileCheck2 />}</span><div><strong>{run.review ? `${run.review.checks.filter((check) => check.status === 'passed').length} checks passed${run.review.checks.some((check) => check.status !== 'passed') ? ' · review notes' : ''}` : 'Static review pending'}</strong><small>{run.review?.note ?? 'The next pipeline step checks file wiring and obvious client-side risks.'}</small></div></div>
      </> : <div className="build-empty-state">
        <div className="empty-project-mark"><FolderCode /></div>
        <h3>{busy ? 'The build is taking shape' : error ? 'Build needs attention' : 'A real starter, not a mockup'}</h3>
        <p>{busy ? 'Your plan and files will appear here as each pipeline step completes.' : error ? error.message : `Choose ${projectTypeLabels[projectType].toLowerCase()} mode, describe what you want, and Orbit will turn it into a plan, source files, and review notes.`}</p>
        <div className="empty-capabilities"><span><Check /> Clear milestones</span><span><Check /> Downloadable source</span><span><Check /> Isolated preview</span></div>
      </div>}
      {run.review?.checks && <div className="review-check-list">{run.review.checks.map((check) => <div className="review-check" key={check.label}><span className={`check-status status-${check.status}`} /> <span><strong>{check.label}</strong><small>{check.detail}</small></span></div>)}</div>}
      <div className="studio-footer build-studio-footer"><span><span className="safe-dot" /> Review before shipping</span>{files.length > 0 && <button onClick={() => downloadBundle(run.plan!, files)}><ArrowDownToLine /> Download ZIP</button>}</div>
    </div>}
    {tab === 'plan' && <div className="studio-content build-studio-content">
      {run.plan ? <>
        <div className="plan-overview"><span className="project-type-chip">{projectTypeLabels[run.plan.projectType]}</span><h3>{run.plan.title}</h3><p>{run.plan.summary}</p></div>
        <div className="plan-detail"><span className="section-kicker">FOR</span><p>{run.plan.audience}</p></div>
        <div className="plan-detail"><span className="section-kicker">DESIGN DIRECTION</span><p>{run.plan.designDirection}</p></div>
        <div className="plan-detail"><span className="section-kicker">STACK</span><div className="stack-chips">{run.plan.stack.map((item) => <span key={item}>{item}</span>)}</div></div>
        <div className="plan-detail"><span className="section-kicker">FEATURES</span><ul className="plan-features">{run.plan.features.map((feature) => <li key={feature}><Check />{feature}</li>)}</ul></div>
        <div className="plan-detail"><span className="section-kicker">MILESTONES</span><ol className="milestone-list">{run.plan.milestones.map((step, index) => <li key={`${step.title}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{step.title}</strong><p>{step.detail}</p><small>Done when: {step.acceptance}</small></div></li>)}</ol></div>
        <div className="plan-detail"><span className="section-kicker">QUALITY BAR</span><ul className="plan-features">{run.plan.qualityChecks.map((item) => <li key={item}><Check />{item}</li>)}</ul></div>
      </> : <div className="build-empty-state compact-empty"><span className="empty-project-mark"><Sparkles /></span><h3>Plan appears here</h3><p>Orbit turns your request into a scoped build plan before generating files.</p></div>}
    </div>}
    {tab === 'files' && <div className="studio-content build-studio-content">
      {files.length ? <>
        <div className="file-browser-head"><span><FolderCode /> PROJECT FILES</span><span>{files.length} files</span></div>
        <div className="file-tabs" role="tablist" aria-label="Generated project files">{files.map((file) => <button key={file.path} role="tab" aria-selected={(activeFile?.path ?? '') === file.path} onClick={() => setSelectedFile(file.path)}><FileText />{file.path}</button>)}</div>
        <div className="source-toolbar"><span><Code2 /> {activeFile?.language ?? 'source'}</span><button onClick={copyFile}><Clipboard /> Copy</button></div>
        <pre className="source-view build-source-view"><code>{activeFile?.content ?? ''}</code></pre>
        <div className="source-safety-note"><ShieldCheck /><span>Generated source is displayed as text. Review it before running or sharing.</span></div>
        {run.filesPart?.state === 'output-error' && <div className="error-note" role="alert">{run.filesPart.errorText ?? 'Source generation failed. Try a smaller brief.'}</div>}
      </> : <div className="build-empty-state compact-empty"><span className="empty-project-mark"><Code2 /></span><h3>Source files appear here</h3><p>Once the build step completes, inspect each generated file and export the project bundle.</p></div>}
    </div>}
  </aside>
}
