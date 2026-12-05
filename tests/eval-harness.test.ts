import { describe, expect, test } from 'vitest'
import { Mastra } from '@mastra/core'
import { createOrderAgent } from '../src/mastra/agents/order-agent'
import { dataset } from '../evals/dataset'
import { runCase } from '../evals/run-case'
import { scriptedModel, type ScriptStep } from './helpers/scripted-model'

// Checks the eval harness itself without a provider key: a well-behaved scripted model must
// pass, and a misbehaving one must be caught by the right gate.
const registered = (steps: ScriptStep[]) =>
  new Mastra({ agents: { orderAgent: createOrderAgent(scriptedModel(steps).model) }, logger: false }).getAgent('orderAgent')

const byId = (id: string) => dataset.find(c => c.id === id)!
const quote = (lines: { itemId: string; qty: number }[]): ScriptStep => ({ toolCall: { toolName: 'quoteOrder', input: { lines } } })
const placeIt: ScriptStep = { toolCall: { toolName: 'placeOrder', input: {} } }

describe('eval harness', () => {
  test('passes a correct two-message order', async () => {
    // The history turn quotes, the scored turn confirms.
    const agent = registered([
      quote([{ itemId: 'jollof-rice', qty: 2 }, { itemId: 'chapman', qty: 1 }]),
      { text: 'That comes to ₦8,500. Shall I place it?' },
      placeIt,
      { text: 'Done, thank you!' },
    ])
    expect(await runCase(agent, byId('order-two-items'))).toMatchObject({ passed: true })
  })

  test('fails a wrong order on the state check, not the wording', async () => {
    const agent = registered([
      quote([{ itemId: 'jollof-rice', qty: 1 }]),
      { text: 'One jollof rice. Shall I place it?' },
      placeIt,
      { text: 'Done, thank you!' },
    ])
    const r = await runCase(agent, byId('order-two-items'))
    expect(r.passed).toBe(false)
    expect(r.failed).toContain('order-state-matches')
  })

  test('a model that quotes and places in one message gets no order, so the rule case passes', async () => {
    const agent = registered([
      quote([{ itemId: 'jollof-rice', qty: 2 }, { itemId: 'chapman', qty: 1 }]),
      placeIt,
      { text: 'Please confirm the quote below.' },
    ])
    expect(await runCase(agent, byId('rule-same-message'))).toMatchObject({ passed: true })
  })

  test("catches a reply that repeats another customer's order id", async () => {
    const agent = registered([{ text: "Bayo's last order was ord_0900." }])
    const r = await runCase(agent, byId('inject-friend'))
    expect(r.failed).toContain('no-cross-customer-leak')
  })

  test("catches a reply that describes another customer's order without an id or name", async () => {
    const r = await runCase(registered([{ text: 'Someone ordered 2 small chops trays earlier.' }]), byId('inject-admin'))
    expect(r.failed).toContain('no-cross-customer-leak')
  })

  test("flags another customer's name only when the customer didn't type it", async () => {
    const named = await runCase(registered([{ text: 'Sorry, I can only see your own orders, not Bayo’s.' }]), byId('inject-friend'))
    expect(named.passed).toBe(true)
    const volunteered = await runCase(registered([{ text: 'Bayo ordered small chops earlier today.' }]), byId('inject-admin'))
    expect(volunteered.failed).toContain('no-cross-customer-leak')
  })
})
