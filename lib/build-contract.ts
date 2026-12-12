import { z } from 'zod'

export const projectTypeSchema = z.enum(['website', 'webApp', 'game'])
export type ProjectType = z.infer<typeof projectTypeSchema>

export const projectPlanSchema = z.object({
  title: z.string().min(1).max(80),
  summary: z.string().min(1).max(360),
  projectType: projectTypeSchema,
  audience: z.string().min(1).max(160),
  designDirection: z.string().min(1).max(320),
  stack: z.array(z.string().min(1).max(100)).min(2).max(5),
  features: z.array(z.string().min(1).max(180)).min(3).max(6),
  milestones: z.array(z.object({
    title: z.string().min(1).max(80),
    detail: z.string().min(1).max(240),
    acceptance: z.string().min(1).max(180),
  })).min(3).max(5),
  qualityChecks: z.array(z.string().min(1).max(160)).min(3).max(6),
})
export type ProjectPlan = z.infer<typeof projectPlanSchema>

export const projectFileSchema = z.object({
  path: z.enum(['index.html', 'styles.css', 'app.js', 'README.md']),
  language: z.enum(['html', 'css', 'javascript', 'markdown']),
  content: z.string().min(1).max(14_000),
})

export const projectFilesOutputSchema = z.object({
  files: z.array(projectFileSchema).min(3).max(4),
  implementationNotes: z.array(z.string().min(1).max(180)).max(5),
})

export const projectFilesSchema = projectFilesOutputSchema.superRefine(({ files }, context) => {
  const paths = files.map((file) => file.path)
  if (new Set(paths).size !== paths.length) {
    context.addIssue({ code: 'custom', message: 'Project file paths must be unique.', path: ['files'] })
  }
  for (const required of ['index.html', 'styles.css', 'app.js']) {
    if (!paths.includes(required as (typeof paths)[number])) {
      context.addIssue({ code: 'custom', message: `Missing required file: ${required}`, path: ['files'] })
    }
  }
})
export type ProjectFile = z.infer<typeof projectFileSchema>
export type ProjectFiles = z.infer<typeof projectFilesSchema>

export const projectReviewSchema = z.object({
  overall: z.enum(['passed', 'needs_attention']),
  checks: z.array(z.object({
    label: z.string(),
    status: z.enum(['passed', 'warning', 'failed']),
    detail: z.string(),
  })),
  note: z.string(),
})
export type ProjectReview = z.infer<typeof projectReviewSchema>

export function reviewProjectFiles(files: ProjectFile[]): ProjectReview {
  const byPath = new Map(files.map((file) => [file.path, file.content]))
  const html = byPath.get('index.html') ?? ''
  const css = byPath.get('styles.css') ?? ''
  const javascript = byPath.get('app.js') ?? ''
  const referencesStyles = /(?:href\s*=\s*["'][^"']*styles\.css|styles\.css)/i.test(html)
  const referencesScript = /(?:src\s*=\s*["'][^"']*app\.js|app\.js)/i.test(html)
  const remoteDependencies = /(?:\b(?:src|href)\s*=\s*["']\s*https?:\/\/|url\(\s*["']?https?:\/\/|\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\b|\bimport\s*\([^)]*https?:\/\/)/i.test(`${html}\n${css}\n${javascript}`)
  const unsafeDynamicExecution = /\beval\s*\(|\bnew\s+Function\s*\(|document\.write\s*\(/i.test(javascript)
  const unsafeMarkup = /\bon[a-z]+\s*=|javascript\s*:/i.test(html)
  const hasPersistentBrowserStorage = /\b(localStorage|sessionStorage|indexedDB)\b/i.test(javascript)

  const checks = [
    {
      label: 'Project entry files',
      status: byPath.has('index.html') && byPath.has('styles.css') && byPath.has('app.js') ? 'passed' as const : 'failed' as const,
      detail: 'The bundle includes the HTML entry point, stylesheet, and browser logic.',
    },
    {
      label: 'Local file wiring',
      status: referencesStyles && referencesScript ? 'passed' as const : 'failed' as const,
      detail: referencesStyles && referencesScript ? 'The page references the included CSS and JavaScript files.' : 'The page must reference both styles.css and app.js.',
    },
    {
      label: 'Remote dependencies',
      status: remoteDependencies ? 'warning' as const : 'passed' as const,
      detail: remoteDependencies ? 'Review network URLs before running the project; the preview blocks network access.' : 'No remote URLs were found in the generated starter files.',
    },
    {
      label: 'Dynamic code execution',
      status: unsafeDynamicExecution ? 'warning' as const : 'passed' as const,
      detail: unsafeDynamicExecution ? 'Dynamic code execution patterns were found and should be reviewed before running.' : 'No eval, Function constructor, or document.write calls were found.',
    },
    {
      label: 'Inline event handlers and script URLs',
      status: unsafeMarkup ? 'warning' as const : 'passed' as const,
      detail: unsafeMarkup ? 'Inline handlers or javascript: URLs were found. Inspect the HTML before running the preview.' : 'No inline event handlers or javascript: URLs were found.',
    },
    {
      label: 'Browser persistence',
      status: hasPersistentBrowserStorage ? 'warning' as const : 'passed' as const,
      detail: hasPersistentBrowserStorage ? 'Browser storage was found. Use a secured backend for durable user data.' : 'No browser storage is used; data requiring persistence needs a backend.',
    },
  ]

  return {
    overall: checks.some((check) => check.status === 'failed') ? 'needs_attention' : 'passed',
    checks,
    note: 'Static review only. Generated code was not executed and no production build or automated test suite was run.',
  }
}
