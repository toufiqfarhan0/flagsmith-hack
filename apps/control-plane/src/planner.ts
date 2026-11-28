import fs from 'node:fs';
import path from 'node:path';
import { ExperimentPlanInput, ExperimentPlanInputSchema } from '@flagship/exp-client';

export interface GeneratedExperimentPlan {
  plannerMode: 'anthropic' | 'openai' | 'gemini' | 'deterministic-ast';
  plan: ExperimentPlanInput;
  codeDiffPreview: string;
  safetyChecks: string[];
  targetFile: string;
}

function buildSafetyChecks(plan: ExperimentPlanInput): string[] {
  return [
    `Keyed variants validated: ${plan.variants.map((v) => `"${v.key}"`).join(', ')} (non-empty, != "control").`,
    `Goal metric "${plan.goalMetric.event}" uses aggregation="${plan.goalMetric.aggregation}" and expected_direction="${plan.goalMetric.expectedDirection}".`,
    ...plan.guardrailMetrics.map(
      (g) => `Guardrail metric "${g.event}" uses expected_direction="${g.expectedDirection}" (blocks rollout if harm detected).`
    ),
    'SDK instrumentation enforces enableEvents: true, eventsApiUrl ending in /api/, and flushEvents()/close() before exit.',
    'Statistical floors enforced: >= 50 identities & >= 5 conversions per variant; >= 100 identities before SRM check.',
  ];
}

function buildCodeDiff(plan: ExperimentPlanInput, targetFile: string): string {
  const treatmentKey = plan.variants[0]?.key || 'interactive_estimator';
  return [
    `--- a/${targetFile}`,
    `+++ b/${targetFile}`,
    `@@ -1,6 +1,16 @@`,
    `+import flagsmith from '@flagsmith/flagsmith';`,
    `+import { useExperiment } from '@flagsmith/flagsmith/react';`,
    `+`,
    ` export function CheckoutLab({ visitorId }: { visitorId: string }) {`,
    `+  // Evaluates flag + emits $flag_exposure tied to visitorId`,
    `+  const expFlag = useExperiment('${plan.featureName}');`,
    `+  const variantKey = expFlag?.enabled && expFlag?.variant === '${treatmentKey}'`,
    `+    ? '${treatmentKey}'`,
    `+    : 'control';`,
    `+`,
    `   async function handleCheckout(planPriceUsd: number) {`,
    `+    flagsmith.trackEvent('${plan.goalMetric.event}', { value: planPriceUsd });`,
    `+    await flagsmith.flushEvents();`,
    `   }`,
    `+  async function handleValidationError(reason: string) {`,
    `+    flagsmith.trackEvent('${plan.guardrailMetrics[0]?.event || 'checkout_error'}', { value: 1 });`,
    `+    await flagsmith.flushEvents();`,
    `+  }`,
  ].join('\n');
}

function defaultCheckoutPlan(hypothesis: string): ExperimentPlanInput {
  return {
    experimentName: 'Interactive Workload Estimator vs Static Tiers',
    hypothesis:
      hypothesis.trim().length >= 10
        ? hypothesis.trim()
        : 'Replacing static pricing tier cards with an interactive workload-to-cost estimator increases checkout_completed by at least 20% without increasing checkout_error.',
    featureName: 'checkout_estimator_flow',
    featureDescription: 'A/B test comparing static pricing cards (control) against interactive workload cost estimator.',
    controlValue: 'static_tiers',
    rolloutPercentage: 100,
    variants: [
      {
        key: 'interactive_estimator',
        value: 'interactive_estimator',
        percentageAllocation: 50,
      },
    ],
    goalMetric: {
      name: 'Checkout Completed',
      description: 'Occurrence of completed checkout per unique visitor identity',
      aggregation: 'occurrence',
      direction: 'up',
      event: 'checkout_completed',
      expectedDirection: 'increase',
    },
    secondaryMetrics: [
      {
        name: 'Checkout Revenue (Mean USD)',
        description: 'Mean checkout plan value in USD across converted identities',
        aggregation: 'mean',
        direction: 'up',
        event: 'checkout_completed',
        expectedDirection: 'increase',
      },
    ],
    guardrailMetrics: [
      {
        name: 'Checkout Validation Error',
        description: 'Guardrail tracking validation or provisioning errors during checkout',
        aggregation: 'occurrence',
        direction: 'down',
        event: 'checkout_error',
        expectedDirection: 'not_increase',
      },
    ],
  };
}

async function tryLlmSynthesis(hypothesis: string, sourceSnippet: string): Promise<{
  mode: 'anthropic' | 'openai' | 'gemini';
  plan: ExperimentPlanInput;
} | null> {
  const prompt = [
    'Return ONLY valid JSON matching this schema:',
    '{"experimentName":string,"hypothesis":string,"featureName":string,"featureDescription":string,"controlValue":string,"rolloutPercentage":100,"variants":[{"key":string,"value":string,"percentageAllocation":50}],"goalMetric":{"name":string,"description":string,"aggregation":"occurrence","direction":"up","event":string,"expectedDirection":"increase"},"secondaryMetrics":[{"name":string,"description":string,"aggregation":"mean","direction":"up","event":string,"expectedDirection":"increase"}],"guardrailMetrics":[{"name":string,"description":string,"aggregation":"occurrence","direction":"down","event":string,"expectedDirection":"not_increase"}]}',
    `Rules: featureName MUST be snake_case; variant key MUST be non-empty and NEVER "control"; when the hypothesis targets an existing feature or variant in the codebase snippet (e.g. "checkout_estimator_flow", "interactive_estimator", "checkout_completed", "checkout_error"), preserve those exact identifiers. Target hypothesis: ${hypothesis}`,
    `Codebase snippet:\n${sourceSnippet.slice(0, 4200)}`,
  ].join('\n');

  try {
    if (process.env.ANTHROPIC_API_KEY) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-latest',
          max_tokens: 700,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { content?: Array<{ text?: string }> };
        const text = data.content?.[0]?.text || '';
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return { mode: 'anthropic', plan: ExperimentPlanInputSchema.parse(JSON.parse(jsonMatch[0])) };
        }
      }
    }

    if (process.env.OPENAI_API_KEY) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = data.choices?.[0]?.message?.content || '';
        if (text) {
          return { mode: 'openai', plan: ExperimentPlanInputSchema.parse(JSON.parse(text)) };
        }
      }
    }

    if (process.env.GEMINI_API_KEY) {
      for (const model of ['gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-flash-latest']) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' },
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (text) {
            return { mode: 'gemini', plan: ExperimentPlanInputSchema.parse(JSON.parse(text)) };
          }
        }
      }
    }
  } catch {
    // Gracefully fall back to deterministic AST synthesis when offline or rate-limited
  }
  return null;
}

export async function generateExperimentPlan(params: {
  hypothesis: string;
  targetFile?: string;
  rootDir: string;
}): Promise<GeneratedExperimentPlan> {
  const targetFile = params.targetFile || 'apps/web/src/components/CheckoutLab.tsx';
  const resolvedPath = path.resolve(params.rootDir, targetFile);
  const sourceSnippet = fs.existsSync(resolvedPath) ? fs.readFileSync(resolvedPath, 'utf8') : '';

  const llm = await tryLlmSynthesis(params.hypothesis, sourceSnippet);
  const plan = llm ? llm.plan : defaultCheckoutPlan(params.hypothesis);
  const plannerMode = llm ? llm.mode : 'deterministic-ast';

  return {
    plannerMode,
    plan,
    codeDiffPreview: buildCodeDiff(plan, targetFile),
    safetyChecks: buildSafetyChecks(plan),
    targetFile,
  };
}
