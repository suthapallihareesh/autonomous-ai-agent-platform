import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { getAgent } from '@/lib/core-agent'
import { readBoundedJson, RequestBodyTooLargeError } from '@/lib/read-json'

export const maxDuration = 30

const inboundSchema = z.object({
  platform: z.literal('generic'),
  conversationId: z.string().min(1).max(160),
  message: z.string().min(1).max(8_000),
})

function validSecret(request: Request, expected: string) {
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const suppliedBuffer = Buffer.from(supplied)
  const expectedBuffer = Buffer.from(expected)
  return suppliedBuffer.length === expectedBuffer.length && timingSafeEqual(suppliedBuffer, expectedBuffer)
}

export async function POST(request: Request) {
  const secret = process.env.CHAT_WEBHOOK_SECRET
  if (!secret) {
    return Response.json({ error: 'Generic webhook is not configured.' }, { status: 503 })
  }
  if (!validSecret(request, secret)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await readBoundedJson(request, 12_000)
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json({ error: 'Request is too large.' }, { status: 413 })
    }
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const parsed = inboundSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({
      error: 'Expected platform="generic", conversationId, and message.',
    }, { status: 400 })
  }

  const result = await getAgent().generate({
    prompt: `Inbound message from the generic authenticated webhook. Conversation ID: ${parsed.data.conversationId}. Do not perform external writes; this endpoint has no interactive approval surface.\n\n${parsed.data.message}`,
    abortSignal: request.signal,
  })

  return Response.json({
    platform: 'generic',
    conversationId: parsed.data.conversationId,
    reply: result.text || 'This request needs a human review before any action can be taken.',
    note: 'Provider-specific signature validation, thread storage, and outbound delivery require a dedicated platform adapter.',
  })
}
