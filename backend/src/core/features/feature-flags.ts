/** Una bandera está activa solo si su variable vale exactamente "true" */
export function isFeatureEnabled(envName: string): boolean {
  return (process.env[envName] ?? '').trim().toLowerCase() === 'true';
}
