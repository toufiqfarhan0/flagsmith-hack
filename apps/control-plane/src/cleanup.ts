export function generateStaleFlagCleanupDiff(params: {
  featureName: string;
  winningDecision: 'variant' | 'control' | 'disable';
  winningVariantKey?: string | null;
  targetFile?: string;
}): { diff: string; cliArchiveCommand: string } {
  const targetFile = params.targetFile || 'apps/web/src/components/CheckoutLab.tsx';
  const keptMode =
    params.winningDecision === 'variant' && params.winningVariantKey
      ? params.winningVariantKey
      : params.winningDecision === 'disable'
      ? 'control'
      : 'control';

  const diff = [
    `--- a/${targetFile}`,
    `+++ b/${targetFile}`,
    `@@ -71,19 +71,9 @@`,
    `   const syncFlagAndExposure = useCallback(`,
    `     (activeId: string) => {`,
    `-      const expFlag = flagsmith.getExperimentFlag('${params.featureName}') as`,
    `-        | { enabled?: boolean; value?: unknown; variant?: string | null; experiment?: { inExperiment?: boolean } }`,
    `-        | undefined;`,
    `-      const resolvedTreatment =`,
    `-        expFlag?.enabled &&`,
    `-        (expFlag?.variant === 'interactive_estimator' || String(expFlag?.value) === 'interactive_estimator');`,
    `-      const nextVariant = resolvedTreatment ? 'interactive_estimator' : 'control';`,
    `+      // Experiment concluded (${params.winningDecision}) -> graduate permanent winner: ${keptMode}`,
    `+      const nextVariant = '${keptMode}';`,
    `       setVariant(nextVariant);`,
    `     },`,
    `     [appendEvent]`,
    `   );`,
  ].join('\n');

  const cliArchiveCommand = `flagsmith feature update ${params.featureName} --archive`;
  return { diff, cliArchiveCommand };
}
