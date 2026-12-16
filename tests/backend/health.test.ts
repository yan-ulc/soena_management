import { describe, expect, it } from 'vitest';

type HealthSnapshot = {
  status: 'ok';
  service: 'app';
  hasSecrets: false;
};

function createHealthSnapshot(): HealthSnapshot {
  return { status: 'ok', service: 'app', hasSecrets: false };
}

describe('bootstrap health fixture', () => {
  it('returns a deterministic, sanitized health snapshot', () => {
    expect(createHealthSnapshot()).toEqual({
      status: 'ok',
      service: 'app',
      hasSecrets: false,
    });
  });
});
