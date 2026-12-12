import { createAgentUIStreamResponse, type UIMessage } from 'ai'
import { z } from 'zod'
import { getAgent, normalizeModel } from '@/lib/core-agent'

export const maxDuration = 30

const chatRequestSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(80),
  model: z.string().optional(),
})

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > 100_000) {
    return Response.json({ error: 'Request is too large.' }, { status: 413 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const parsed = chatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid chat request.' }, { status: 400 })
  }

  const lastMessage = parsed.data.messages.at(-1) as Record<string, unknown> | undefined
  if (lastMessage && JSON.stringify(lastMessage).length > 16_000) {
    return Response.json({ error: 'Message is too long.' }, { status: 413 })
  }

  return createAgentUIStreamResponse({
    agent: getAgent(normalizeModel(parsed.data.model)) as never,
    uiMessages: parsed.data.messages as UIMessage[],
    abortSignal: request.signal,
  })
}
