export const MODEL_OPTIONS = {
  'anthropic/claude-sonnet-5.5': 'Claude Sonnet 5.5',
  'openai/gpt-5.5': 'GPT-5.5',
  'google/gemini-3.8-flash': 'Gemini 3.8 Flash',
  'openrouter/free': 'OpenRouter Free · automatic free model',
  'openrouter/auto': 'OpenRouter Auto · all available models',
} as const

export type AgentModel = string

const modelIdPattern = /^[~A-Za-z0-9][A-Za-z0-9._-]{0,100}\/[A-Za-z0-9][A-Za-z0-9._:/-]{0,150}$/
const builtInModels = new Set(Object.keys(MODEL_OPTIONS).filter((model) => !model.startsWith('openrouter/')))

export function isOpenRouterModel(model: string) {
  return !builtInModels.has(model)
}

export function isValidModelId(model: unknown): model is string {
  return typeof model === 'string' && modelIdPattern.test(model)
}
