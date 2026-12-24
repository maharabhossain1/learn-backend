/** Cache-poisoning race odds. Pure, so the numbers in the scene are testable. */

export const TXIDS = 65_536; // 16-bit DNS transaction ID
export const PORTS = 28_232; // Linux default ephemeral range 32768–60999
export const FORGED_PER_RACE = 100; // forged replies that land before the real answer
export const KAMINSKY_CAP = 10_000; // races the scene simulates before giving up

/** Number of equally likely (TXID, port) combinations the attacker must hit. */
export function guessSpace(randomPorts: boolean): number {
  return randomPorts ? TXIDS * PORTS : TXIDS;
}

/** Probability that at least one of N distinct forged replies matches. */
export function raceOdds(randomPorts: boolean, forged = FORGED_PER_RACE): number {
  return Math.min(1, forged / guessSpace(randomPorts));
}

/** "1 in N" for display. */
export function oneIn(p: number): string {
  return `1 in ${Math.round(1 / p).toLocaleString('en-US')}`;
}

/**
 * Sample how many races a Kaminsky-style attack needs until a forged reply
 * matches (geometric distribution). Returns null if it would take more than `cap`.
 */
export function racesUntilHit(p: number, rand: number, cap = KAMINSKY_CAP): number | null {
  const n = Math.ceil(Math.log(1 - rand) / Math.log(1 - p));
  return n <= cap ? Math.max(1, n) : null;
}
