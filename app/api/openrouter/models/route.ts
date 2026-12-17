import { getOpenRouterModels } from '@/lib/openrouter-models'

export async function GET() {
  try {
    const models = await getOpenRouterModels()
    return Response.json({ models }, {
      headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    })
  } catch {
    return Response.json({ error: 'OpenRouter model catalog is temporarily unavailable.' }, { status: 502 })
  }
}
