import { createAgentUIStreamResponse, type UIMessage } from 'ai'
import { z } from 'zod'
import { getAgent, normalizeModel } from '@/lib/core-agent'
import { readBoundedJson, RequestBodyTooLargeError } from '@/lib/read-json'

export const maxDuration = 60

const chatRequestSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(80),
  model: z.string().optional(),
  mode: z.enum(['build', 'assist']).default('build'),
  projectType: z.enum(['website', 'webApp', 'game']).default('website'),
})

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await readBoundedJson(request, 1_000_000)
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json({ error: 'Request is too large.' }, { status: 413 })
    }
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const parsed = chatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid chat request.' }, { status: 400 })
  }
  if (JSON.stringify(parsed.data).length > 1_000_000) {
    return Response.json({ error: 'Request is too large.' }, { status: 413 })
  }

  const model = normalizeModel(parsed.data.model)
  const openrouterApiKey = request.headers.get('x-openrouter-api-key') ?? undefined
  if (model === 'openrouter/free' && (!openrouterApiKey || openrouterApiKey.length > 512 || /\s/.test(openrouterApiKey))) {
    return Response.json({ error: 'Add a valid OpenRouter API key in AI settings to use OpenRouter Free.' }, { status: 400 })
  }

  const lastMessage = parsed.data.messages.at(-1) as Record<string, unknown> | undefined
  if (lastMessage && JSON.stringify(lastMessage).length > 100_000) {
    return Response.json({ error: 'Message is too long.' }, { status: 413 })
  }

  return createAgentUIStreamResponse({
    agent: getAgent(model, parsed.data.mode, parsed.data.projectType, openrouterApiKey) as never,
    uiMessages: parsed.data.messages as UIMessage[],
    abortSignal: request.signal,
    onError: (error) => {
      const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
      const billingRequired = /add-credit-card|credit card|AI Gateway.*billing/i.test(detail)
      console.error('[v0] Orbit agent stream failed:', billingRequired ? 'AI Gateway billing is required.' : 'Agent request failed.')
      return billingRequired
        ? 'AI Gateway billing setup is required for this Vercel team. Update team billing, then retry.'
        : 'The agent could not complete this request. Check AI Gateway setup and try again.'
    },
  })
}
