import { IdyAssessment } from './IdyAssessment';
import { NoEvidenceBlock, PainScoreBlock } from './PainScoreBlock';
import { evidenceScore } from '@/lib/validate/score-tier';
import type { PainEvidenceResult } from '@/lib/schemas';

interface VerdictSectionProps {
  result: PainEvidenceResult;
  revealId?: string;
}

export function VerdictSection({ result, revealId }: VerdictSectionProps) {
  const score = evidenceScore(result);
  return (
    <div className="space-y-6">
      {result.assessment && (
        <IdyAssessment
          assessment={result.assessment}
          score={score}
          revealId={revealId}
        />
      )}
      {score != null ? (
        <PainScoreBlock score={score} breakdown={result.scoreBreakdown} />
      ) : (
        result.totalQuotes === 0 && <NoEvidenceBlock />
      )}
    </div>
  );
}
