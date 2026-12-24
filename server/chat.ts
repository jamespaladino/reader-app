// One question about a book: the shape of the request and what the AI is sent. Shared by the companion server and the hosted function.
import { z } from 'zod'
import { contextBlock, fitContext, recentTurns, systemPrompt } from '../src/ai/prompt.ts'
import type { ChatRequest } from '../src/ai/types.ts'

const text = (max: number) => z.string().max(max)
export const chatSchema = z.object({
  tier: z.enum(['standard']),
  feature: z.literal('conversation'),
  bookId: text(100).optional(),
  conversationId: text(100).optional(),
  book: z.object({
    title: text(500).min(1),
    authors: z.array(text(200)).max(10),
    publicationYear: z.number().int().optional(),
    description: text(20_000).optional(),
  }),
  context: z.array(z.object({
    kind: z.literal('passage'),
    text: text(50_000).min(1),
    pageNumber: z.number().int().optional(),
    chapter: text(100).optional(),
  })).max(20),
  angle: text(2_000).optional(),
  library: z.array(z.object({
    title: text(500), authors: z.array(text(200)).max(10), status: z.enum(['read', 'reading']), rating: z.number().int().min(1).max(5).optional(),
  })).max(200).optional(),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(50_000).min(1) })).min(1).max(200),
}) satisfies z.ZodType<ChatRequest>

export const chatPrompt = (request: ChatRequest) => ({
  system: systemPrompt + '\n\nReading context:\n\n' + contextBlock(request.book, fitContext(request.context), { angle: request.angle, library: request.library }),
  messages: recentTurns(request.messages),
})
