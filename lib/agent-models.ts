export const MODEL_OPTIONS = {
  'anthropic/claude-sonnet-4.5': 'Claude Sonnet 4.5',
  'openai/gpt-4o': 'GPT-4o',
  'google/gemini-2.5-pro': 'Gemini 2.5 Pro',
} as const

export type AgentModel = keyof typeof MODEL_OPTIONS
