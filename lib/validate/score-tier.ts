// Single source of truth for the idea-score bands, shared by the score card
// verdict and the Idy reveal animation. Thresholds match scoreVerdict in
// components/validate/PainScoreBlock.tsx.
export type ScoreTier = 'strong' | 'promising' | 'weak';

export function scoreTier(score: number): ScoreTier {
  if (score >= 70) return 'strong';
  if (score >= 40) return 'promising';
  return 'weak';
}

// A run that found no evidence has nothing to score. Older saved runs stored
// 0 in that case, so the quote count decides, not the stored score.
export function evidenceScore(result: {
  score?: number;
  totalQuotes: number;
}): number | undefined {
  return result.totalQuotes > 0 ? result.score : undefined;
}
