import { z } from 'zod'

const openRouterModelSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(300),
  description: z.string().max(4000).nullish().transform((value) => value ?? ''),
  context_length: z.number().int().nonnegative().nullish().transform((value) => value ?? 0),
  pricing: z.object({
    prompt: z.string().nullish().transform((value) => value ?? 'unknown'),
    completion: z.string().nullish().transform((value) => value ?? 'unknown'),
  }).nullish().transform((value) => value ?? { prompt: 'unknown', completion: 'unknown' }),
})

const openRouterCatalogSchema = z.object({ data: z.array(z.unknown()) })

export type OpenRouterModel = {
  id: string
  name: string
  description: string
  contextLength: number
  promptPrice: string
  completionPrice: string
  free: boolean
}

export async function getOpenRouterModels(): Promise<OpenRouterModel[]> {
  const response = await fetch('https://openrouter.ai/api/v1/models', {
    headers: { Accept: 'application/json' },
    next: { revalidate: 3600 },
  })
  if (!response.ok) throw new Error('OpenRouter model catalog is unavailable.')

  const payload = openRouterCatalogSchema.parse(await response.json())
  const models = payload.data.flatMap((item) => {
    const parsed = openRouterModelSchema.safeParse(item)
    if (!parsed.success || !/^[~A-Za-z0-9][A-Za-z0-9._-]{0,100}\/[A-Za-z0-9][A-Za-z0-9._:/-]{0,150}$/.test(parsed.data.id)) return []

    const promptPrice = parsed.data.pricing.prompt
    const completionPrice = parsed.data.pricing.completion
    return [{
      id: parsed.data.id,
      name: parsed.data.name,
      description: parsed.data.description,
      contextLength: parsed.data.context_length,
      promptPrice,
      completionPrice,
      free: Number(promptPrice) === 0 && Number(completionPrice) === 0,
    }]
  })

  return [...new Map(models.map((model) => [model.id, model])).values()]
    .sort((first, second) => first.name.localeCompare(second.name))
}
