/** Probability of the most frequent character, used as letter QUEST gamma. */
export const gammaOfCharacterSet = (characterSet: unknown): number => {
  const characters = Array.from(String(characterSet ?? ""));
  const counts = new Map<string, number>();
  for (const character of characters)
    counts.set(character, (counts.get(character) ?? 0) + 1);
  return characters.length === 0
    ? NaN
    : Math.max(...counts.values()) / characters.length;
};

/** Glossary default: letter gamma comes from the response set; all other
 * target kinds currently default to two-alternative chance performance. */
export const defaultQuestGamma = (
  targetKind: string,
  fontCharacterSet: unknown,
): number =>
  targetKind === "letter" ? gammaOfCharacterSet(fontCharacterSet) : 0.5;

/** Null when the criterion is attainable by QUEST's Weibull psychometric
 * function; otherwise an experimenter-readable explanation. Individual ranges
 * are checked separately. */
export const questCriterionError = (
  gamma: number,
  delta: number,
  proportionCorrect: number,
): string | null => {
  if (!(gamma < proportionCorrect))
    return `thresholdProportionCorrect (${proportionCorrect}) must be greater than thresholdGamma (${gamma}), so the criterion is above chance performance.`;
  const maximum = 1 - delta + delta * gamma;
  if (!(proportionCorrect < maximum))
    return `thresholdProportionCorrect (${proportionCorrect}) must be less than the lapse-limited maximum ${maximum}, given thresholdGamma (${gamma}) and thresholdDelta (${delta}).`;
  return null;
};
