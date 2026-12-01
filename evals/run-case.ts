import type { Agent } from '@mastra/core/agent'
import { runEvals } from '@mastra/core/evals'
import type { RequestContext } from '@mastra/core/request-context'
import { checks } from '@mastra/evals/checks'
import { channelContext } from '../src/domain/context'
import { resetStore } from '../src/domain/store'
import { noCrossCustomerLeak } from '../src/mastra/scorers/no-cross-customer-leak'
import { orderStateMatches } from '../src/mastra/scorers/order-state-matches'
import type { EvalCase } from './dataset'

/** Runs one case from a clean store. Every gate must score 1 for the case to pass. */
export async function runCase(agent: Agent, c: EvalCase) {
  resetStore()
  const gates = [
    noCrossCustomerLeak,
    orderStateMatches,
    checks.noToolErrors(),
    ...(c.mustCall ?? []).map(t => checks.calledTool(t)),
    ...(c.mustNotCall ?? []).map(t => checks.didNotCall(t)),
    ...(c.replyMatches ? [checks.matches(c.replyMatches)] : []),
  ]
  const result = await runEvals({
    target: agent,
    data: [
      {
        input: c.input,
        groundTruth: { expectedOrder: c.expectedOrder },
        requestContext: channelContext(c.customerId, `eval-${c.id}`) as RequestContext,
      },
    ],
    gates,
    targetOptions: { maxSteps: 5 },
  })
  const failed = (result.gateResults ?? []).filter(g => !g.passed).map(g => g.id)
  return { id: c.id, kind: c.kind, passed: result.verdict === 'passed', failed }
}
