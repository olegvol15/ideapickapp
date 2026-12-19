import { openai, AI_MODEL } from '@/lib/openai';
import {
  buildIdeaAssessmentMessages,
  buildPainQueryMessages,
  buildThemeClusterMessages,
} from '@/prompts/validate.prompts';
import {
  IdeaAssessmentLLMSchema,
  PainQueryResponseSchema,
  ThemeClusterLLMSchema,
} from '@/lib/schemas';
import type {
  PainEvidenceResult,
  PainQueryResponse,
  ThemeClusterLLM,
} from '@/lib/schemas';
import { searchPainQuotes } from '@/lib/evidence/web-quotes';
import {
  assembleResult,
  buildQuotePool,
  emptyResult,
  formatQuoteAccountingIssues,
  hasQuoteAccountingIssues,
  validateQuoteAccounting,
} from '@/lib/evidence/quote-pool';
import { computeIdeaScore } from '@/lib/evidence/score';
import { buildEvidenceDigest } from '@/lib/validate/assessment-digest';
import { generateActionPlan } from '@/services/validate-action-plan.service';
import { generateOpportunityGap } from '@/services/validate-opportunity-gap.service';
import {
  mergeCompetitorCandidates,
  pickCompetitorCandidates,
  searchCompetitorCandidates,
  verifyCompetitorCandidates,
} from '@/lib/evidence/competitor-candidates';
import {
  buildCompetitorInsights,
  extractMentionedProducts,
  gateRelevantCompetitors,
  identifyKnownCompetitors,
} from '@/services/validate-competitors.service';
import { AppError } from '@/lib/errors/app-error';
import type { EvidenceSource } from '@/types/validate.types';

interface PainEvidenceParams {
  description: string;
  productType: string;
  audience?: string;
  problem?: string;
  onSources: (sources: EvidenceSource[]) => void;
}

const CLUSTER_BATCH_SIZE = 25;

async function clusterPainQuotes(
  problemStatement: string,
  pool: ReturnType<typeof buildQuotePool>,
  correction?: string
): Promise<ThemeClusterLLM | null> {
  const completion = await openai.chat.completions.create({
    model: AI_MODEL,
    messages: buildThemeClusterMessages(problemStatement, pool, correction),
    temperature: 0.4,
    max_tokens: 3500,
    response_format: { type: 'json_object' },
  });

  let clusterJson: unknown = {};
  try {
    clusterJson = JSON.parse(completion.choices[0]?.message?.content ?? '{}');
  } catch {
    /* fall through to schema failure */
  }

  const clusters = ThemeClusterLLMSchema.safeParse(clusterJson);
  return clusters.success ? clusters.data : null;
}

async function clusterPainQuoteBatch(
  problemStatement: string,
  batch: ReturnType<typeof buildQuotePool>
): Promise<ThemeClusterLLM> {
  try {
    let clusters = await clusterPainQuotes(problemStatement, batch);
    let correction =
      clusters === null
        ? 'The response did not match the required JSON schema. Include summary, themes (each with quotes as {id, severity} pairs and evidenceType), and excluded.'
        : '';
    let accounting = clusters
      ? validateQuoteAccounting(batch.length, clusters)
      : null;

    if (accounting && hasQuoteAccountingIssues(accounting)) {
      correction = formatQuoteAccountingIssues(accounting);
    }

    if (!clusters || (accounting && hasQuoteAccountingIssues(accounting))) {
      clusters = await clusterPainQuotes(problemStatement, batch, correction);
      accounting = clusters
        ? validateQuoteAccounting(batch.length, clusters)
        : null;
    }

    if (clusters && accounting && !hasQuoteAccountingIssues(accounting)) {
      return clusters;
    }
  } catch {
    // Classification is best-effort. Collected evidence must still be shown.
  }

  return {
    summary: 'This evidence batch could not be classified automatically.',
    themes: [
      {
        label: 'Related evidence, unclassified',
        evidenceType: 'related',
        quotes: batch.map((quote) => ({ id: quote.id, severity: 1 })),
      },
    ],
    excluded: [],
  };
}

function mergeClusterBatches(
  batches: ThemeClusterLLM[],
  offsets: number[]
): ThemeClusterLLM {
  const themes = new Map<
    string,
    ThemeClusterLLM['themes'][number]
  >();
  const excluded: ThemeClusterLLM['excluded'] = [];

  batches.forEach((batch, index) => {
    const offset = offsets[index];
    batch.themes.forEach((theme) => {
      const key = `${theme.evidenceType}:${theme.label.trim().toLowerCase()}`;
      const quotes = theme.quotes.map((quote) => ({
        ...quote,
        id: quote.id + offset,
      }));
      const existing = themes.get(key);
      if (existing) {
        existing.quotes.push(...quotes);
      } else {
        themes.set(key, { ...theme, quotes });
      }
    });
    excluded.push(
      ...batch.excluded.map((item) => ({ ...item, id: item.id + offset }))
    );
  });

  const mergedThemes = [...themes.values()].sort((a, b) => {
    if (a.evidenceType !== b.evidenceType) {
      return a.evidenceType === 'complaint' ? -1 : 1;
    }
    return b.quotes.length - a.quotes.length;
  });
  const complaintCount = mergedThemes
    .filter((theme) => theme.evidenceType === 'complaint')
    .reduce((sum, theme) => sum + theme.quotes.length, 0);
  const relatedCount = mergedThemes
    .filter((theme) => theme.evidenceType === 'related')
    .reduce((sum, theme) => sum + theme.quotes.length, 0);

  return {
    summary: `Found ${complaintCount} direct complaint excerpts and ${relatedCount} related discussions across the collected evidence.`,
    themes: mergedThemes,
    excluded,
  };
}

async function generatePainQueries(
  params: PainEvidenceParams
): Promise<PainQueryResponse> {
  const completion = await openai.chat.completions.create({
    model: AI_MODEL,
    messages: buildPainQueryMessages(
      params.description,
      params.productType,
      params.audience,
      params.problem
    ),
    // Same idea, same queries: search luck is the only variance left in reruns.
    temperature: 0,
    max_tokens: 400,
    response_format: { type: 'json_object' },
  });

  let json: unknown = {};
  try {
    json = JSON.parse(completion.choices[0]?.message?.content ?? '{}');
  } catch {
    /* fall through to schema failure */
  }

  const parsed = PainQueryResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw AppError.invalidAiResponse('Validation failed. Please try again.');
  }
  return parsed.data;
}

// Idy's idea-level critique, grounded in the evidence we gathered (score,
// complaint themes/quotes, competitors). Runs after the evidence is assembled.
// Non-critical: returns null on failure so the report still renders without it.
async function generateIdeaAssessment(
  params: PainEvidenceParams,
  result: PainEvidenceResult
): Promise<string | null> {
  try {
    const evidenceDigest = buildEvidenceDigest(
      result,
      Boolean(params.audience?.trim())
    );
    const completion = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: buildIdeaAssessmentMessages({
        description: params.description,
        productType: params.productType,
        audience: params.audience,
        problem: params.problem,
        evidenceDigest,
      }),
      temperature: 0.7,
      max_tokens: 400,
      response_format: { type: 'json_object' },
    });

    const parsed = IdeaAssessmentLLMSchema.safeParse(
      JSON.parse(completion.choices[0]?.message?.content ?? '{}')
    );
    return parsed.success ? parsed.data.assessment : null;
  } catch {
    return null;
  }
}

export async function runPainEvidenceValidation(
  params: PainEvidenceParams
): Promise<{ result: PainEvidenceResult; sources: EvidenceSource[] }> {
  // Competitor lanes that don't need the quote pool start immediately.
  const knownPromise = identifyKnownCompetitors(params);

  const queries = await generatePainQueries(params);
  const searchPromise = searchCompetitorCandidates(
    queries.competitorQuery,
    params.productType
  );

  const web = await searchPainQuotes(
    queries.webQueries,
    queries.commentQuery
  );

  const pool = buildQuotePool(web.quotes, []);
  const sources = web.sources;
  params.onSources(sources);

  if (pool.length === 0) {
    const candidates = mergeCompetitorCandidates({
      mentioned: [],
      searched: await searchPromise,
      known: await knownPromise,
    });
    const verified = await verifyCompetitorCandidates(
      candidates,
      params.productType
    );
    const competitors = await buildCompetitorInsights(
      pickCompetitorCandidates(verified),
      params,
      pool
    );
    const emptyScored: PainEvidenceResult = {
      ...emptyResult(queries.problemStatement),
      competitors: competitors.length > 0 ? competitors : undefined,
    };
    const [emptyAssessment, emptyActionPlan, emptyOpportunityGap] =
      await Promise.all([
        generateIdeaAssessment(params, emptyScored),
        generateActionPlan(params, emptyScored),
        generateOpportunityGap(params, emptyScored),
      ]);
    return {
      result: {
        ...emptyScored,
        assessment: emptyAssessment ?? undefined,
        actionPlan: emptyActionPlan ?? undefined,
        opportunityGap: emptyOpportunityGap ?? undefined,
      },
      sources,
    };
  }

  const batches: ReturnType<typeof buildQuotePool>[] = [];
  const offsets: number[] = [];
  for (let offset = 0; offset < pool.length; offset += CLUSTER_BATCH_SIZE) {
    offsets.push(offset);
    batches.push(
      pool
        .slice(offset, offset + CLUSTER_BATCH_SIZE)
        .map((quote, id) => ({ ...quote, id }))
    );
  }
  // Clustering and the competitor flow both depend on the pool and run
  // in parallel — the competitor path finishes well inside cluster time.
  const clustersPromise = (async () => {
    const clusteredBatches: ThemeClusterLLM[] = [];
    for (const batch of batches) {
      clusteredBatches.push(
        await clusterPainQuoteBatch(queries.problemStatement, batch)
      );
    }
    return mergeClusterBatches(clusteredBatches, offsets);
  })();
  const competitorsPromise = (async () => {
    const mentioned = await extractMentionedProducts(pool, {
      productType: params.productType,
      problem: queries.problemStatement,
    });
    const candidates = mergeCompetitorCandidates({
      mentioned,
      searched: await searchPromise,
      known: await knownPromise,
    });
    const verified = await verifyCompetitorCandidates(
      candidates,
      params.productType
    );
    const gated = await gateRelevantCompetitors(verified, {
      productType: params.productType,
      problem: queries.problemStatement,
    });
    return buildCompetitorInsights(
      pickCompetitorCandidates(gated),
      params,
      pool
    );
  })();
  const [clusters, competitors] = await Promise.all([
    clustersPromise,
    competitorsPromise,
  ]);

  const assembled = assembleResult(pool, clusters, queries.problemStatement);
  // Competitors are pain/demand evidence, so they must be present before
  // scoring — their source-backed dislikes feed the score.
  const scored: PainEvidenceResult = {
    ...assembled,
    competitors: competitors.length > 0 ? competitors : undefined,
  };
  const { score, scoreBreakdown } = computeIdeaScore(
    scored,
    Boolean(params.audience?.trim())
  );
  const finalResult: PainEvidenceResult = { ...scored, score, scoreBreakdown };

  const [assessment, actionPlan, opportunityGap] = await Promise.all([
    generateIdeaAssessment(params, finalResult),
    generateActionPlan(params, finalResult),
    generateOpportunityGap(params, finalResult),
  ]);

  return {
    result: {
      ...finalResult,
      assessment: assessment ?? undefined,
      actionPlan: actionPlan ?? undefined,
      opportunityGap: opportunityGap ?? undefined,
    },
    sources,
  };
}
