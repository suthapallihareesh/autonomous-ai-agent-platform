export const MODEL_OPTIONS = {
  'anthropic/claude-sonnet-5.5': 'Claude Sonnet 5.5',
  'openai/gpt-5.5': 'GPT-5.5',
  'google/gemini-3.8-flash': 'Gemini 3.8 Flash',
  'openrouter/free': 'OpenRouter Free',
} as const

export type AgentModel = keyof typeof MODEL_OPTIONS
