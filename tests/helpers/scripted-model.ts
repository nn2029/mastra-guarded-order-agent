import type { MastraModelConfig } from '@mastra/core/llm'
import { MockLanguageModelV3 } from 'ai/test'

/** One model turn: either a tool call or a text reply. */
export type ScriptStep =
  | { toolCall: { toolName: string; input: Record<string, unknown> } }
  | { text: string }
  /** Replies with the raw JSON of the last tool result the model was shown. */
  | { echoLastToolResult: true }

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 10, text: 10, reasoning: 0 },
}

/**
 * A model that follows a fixed script. It lets the tests play a compromised or careless model
 * (forged tool arguments, made-up confirmations) and check that the code still holds the line.
 */
export function scriptedModel(steps: ScriptStep[]) {
  let i = 0
  const prompts: unknown[] = []
  const next = (prompt: unknown) => {
    prompts.push(prompt)
    const step = steps[Math.min(i, steps.length - 1)]
    i++
    if ('echoLastToolResult' in step) {
      const toolParts = JSON.stringify(prompt).match(/"type":"tool-result".*?"output":(\{.*?\})\}/g) ?? []
      return {
        content: [{ type: 'text' as const, text: `Tool said: ${toolParts.at(-1) ?? 'nothing'}` }],
        finishReason: { unified: 'stop' as const, raw: undefined },
      }
    }
    return 'toolCall' in step
      ? {
          content: [
            {
              type: 'tool-call' as const,
              toolCallId: `call_${i}`,
              toolName: step.toolCall.toolName,
              input: JSON.stringify(step.toolCall.input),
            },
          ],
          finishReason: { unified: 'tool-calls' as const, raw: undefined },
        }
      : {
          content: [{ type: 'text' as const, text: step.text }],
          finishReason: { unified: 'stop' as const, raw: undefined },
        }
  }

  const model = new MockLanguageModelV3({
    doGenerate: async options => ({ ...next(options.prompt), usage, warnings: [] }) as never,
    doStream: async options => {
      const { content, finishReason } = next(options.prompt)
      const parts: unknown[] = [{ type: 'stream-start', warnings: [] }]
      for (const c of content) {
        if (c.type === 'text') parts.push({ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: c.text }, { type: 'text-end', id: 't' })
        else parts.push(c)
      }
      parts.push({ type: 'finish', finishReason, usage })
      return {
        stream: new ReadableStream({
          start(controller) {
            for (const p of parts) controller.enqueue(p)
            controller.close()
          },
        }),
      } as never
    },
  })

  // ai@7 ships a newer copy of the V3 interface than Mastra pins; the runtime shape is the same.
  // prompts() returns what the model was shown on each call, to check the conversation history.
  return { model: model as unknown as MastraModelConfig, calls: () => i, prompts: () => prompts }
}
