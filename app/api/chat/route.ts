import { createAgentUIStreamResponse, type UIMessage } from 'ai'
import { z } from 'zod'
import { getAgent, normalizeModel } from '@/lib/core-agent'
import { isOpenRouterModel } from '@/lib/agent-models'
import { getOpenRouterModels } from '@/lib/openrouter-models'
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
  if (isOpenRouterModel(model) && (!openrouterApiKey || openrouterApiKey.length > 512 || /\s/.test(openrouterApiKey))) {
    return Response.json({ error: 'Add a valid OpenRouter API key in AI settings to use this model.' }, { status: 400 })
  }
  if (isOpenRouterModel(model) && model !== 'openrouter/free' && model !== 'openrouter/auto') {
    try {
      const availableModels = await getOpenRouterModels()
      if (!availableModels.some((availableModel) => availableModel.id === model)) {
        return Response.json({ error: 'That OpenRouter model is not in the current catalog. Refresh the model list and choose another.' }, { status: 400 })
      }
    } catch {
      return Response.json({ error: 'The OpenRouter model catalog could not be verified. Try again shortly.' }, { status: 503 })
    }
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
