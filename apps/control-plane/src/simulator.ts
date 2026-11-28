import crypto from 'node:crypto';
import { Flagsmith } from '@flagsmith/nodejs';

export interface SimulateTrafficParams {
  apiUrl: string;
  eventsUrl: string;
  environmentKey: string;
  featureName?: string;
  controlValue?: string;
  count?: number;
  cohortPrefix?: string;
  controlConversionRate?: number;
  treatmentConversionRate?: number;
  controlErrorRate?: number;
  treatmentErrorRate?: number;
  /** Optional scenario override to test guardrail harm detection live */
  simulateGuardrailSpike?: boolean;
}

export interface SimulateTrafficSummary {
  totalIdentities: number;
  byVariant: Record<
    string,
    {
      exposures: number;
      conversions: number;
      errors: number;
      totalRevenueUsd: number;
    }
  >;
}

/** Deterministic pseudo-random in [0, 1) keyed by identity so simulations are reproducible. */
function deterministicUnit(seed: string): number {
  const hash = crypto.createHash('sha256').update(seed).digest();
  return hash.readUInt32BE(0) / 0x100000000;
}

export async function runSdkTrafficSimulation(params: SimulateTrafficParams): Promise<SimulateTrafficSummary> {
  const count = Math.max(10, Math.min(params.count ?? 240, 1000));
  const featureName = params.featureName || 'checkout_estimator_flow';
  const prefix = params.cohortPrefix || `sim_${Date.now()}`;
  const cleanApi = params.apiUrl.replace(/\/+$/, '');
  const apiUrl = cleanApi.endsWith('/api/v1') ? `${cleanApi}/` : `${cleanApi}/api/v1/`;
  const cleanEvents = params.eventsUrl.replace(/\/+$/, '');
  const eventsApiUrl = cleanEvents.endsWith('/api') ? `${cleanEvents}/` : `${cleanEvents}/api/`;

  const client = new Flagsmith({
    environmentKey: params.environmentKey,
    enableEvents: true,
    apiUrl,
    eventProcessorConfig: { eventsApiUrl },
  });

  const controlConvRate = params.controlConversionRate ?? 0.22;
  const treatmentConvRate = params.treatmentConversionRate ?? 0.50;
  const controlErrRate = params.controlErrorRate ?? 0.025;
  const treatmentErrRate = params.simulateGuardrailSpike
    ? 0.28
    : params.treatmentErrorRate ?? 0.02;

  const byVariant: SimulateTrafficSummary['byVariant'] = {};

  try {
    for (let i = 1; i <= count; i++) {
      const identifier = `${prefix}_user_${String(i).padStart(4, '0')}`;
      const flag = await client.getExperimentFlag(featureName, identifier);
      const rawValue = String(flag?.value ?? '');
      const controlBaseline = params.controlValue || 'static_tiers';
      const variantKey =
        (flag as { variant?: string | null })?.variant ||
        (rawValue && rawValue !== controlBaseline && rawValue !== 'control' ? rawValue : 'control');

      if (!byVariant[variantKey]) {
        byVariant[variantKey] = { exposures: 0, conversions: 0, errors: 0, totalRevenueUsd: 0 };
      }
      byVariant[variantKey].exposures += 1;

      const isTreatment = variantKey !== 'control';
      const convRoll = deterministicUnit(`${identifier}:conv`);
      const errRoll = deterministicUnit(`${identifier}:err`);

      const convThreshold = isTreatment ? treatmentConvRate : controlConvRate;
      const errThreshold = isTreatment ? treatmentErrRate : controlErrRate;

      if (errRoll < errThreshold) {
        client.trackEvent('checkout_error', { identifier, value: 1 });
        byVariant[variantKey].errors += 1;
      } else if (convRoll < convThreshold) {
        const planValue = isTreatment ? 149 : 99;
        client.trackEvent('checkout_completed', { identifier, value: planValue });
        byVariant[variantKey].conversions += 1;
        byVariant[variantKey].totalRevenueUsd += planValue;
      }
    }
  } finally {
    await client.close();
  }

  return {
    totalIdentities: count,
    byVariant,
  };
}
