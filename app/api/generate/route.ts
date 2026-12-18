import { NextRequest } from 'next/server';
import { openai, AI_MODEL } from '@/lib/openai';
import { discoverCompetitors } from '@/lib/discovery/router';
import {
  buildQueryGenerationMessages,
  buildAnalysisMessages,
} from '@/prompts/generate.prompts';
import { checkCallerLimits } from '@/lib/supabase/auth';
import { resolveCaller } from '@/lib/api/caller';
import { LIMITS } from '@/lib/rate-limit';
import { validateGenerateInput } from '@/lib/validate-input';
import { GenerateLLMOutputSchema } from '@/lib/schemas';
import { AppError } from '@/lib/errors/app-error';
import { toErrorResponse } from '@/lib/errors/api-handler';
import { ndjsonResponse } from '@/lib/ndjson-response';
import type { GenerateRequest, GenerateResponse } from '@/types';

export const maxDuration = 300;

export const POST = async (req: NextRequest): Promise<Response> => {
  let body: GenerateRequest;

  try {
    const caller = await resolveCaller(req);

    try {
      body = await req.json();
    } catch {
      throw AppError.validation('Invalid request body');
    }

    const { prompt, productType = '', difficulty = '' } = body;
    if (!prompt?.trim()) throw AppError.validation('Prompt is required');
    validateGenerateInput(prompt, productType, difficulty);
    await checkCallerLimits(caller, LIMITS.generate);
  } catch (err) {
    return toErrorResponse(err, req);
  }

  const { prompt, productType = '', difficulty = '' } = body;

  return ndjsonResponse(async (emit) => {
    // Step 1: Generate focused search queries
    const queryCompletion = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: buildQueryGenerationMessages(prompt, productType),
      temperature: 0.4,
      max_tokens: 100,
      response_format: { type: 'json_object' },
    });

    const rawQueries = queryCompletion.choices[0]?.message?.content;
    if (!rawQueries) throw AppError.ai('LLM returned empty response');
    let parsedQueries: { queries?: string[] };
    try {
      parsedQueries = JSON.parse(rawQueries);
    } catch {
      throw AppError.ai('LLM returned invalid JSON');
    }
    const { queries = [] } = parsedQueries;
    if (queries.length === 0)
      throw AppError.ai('LLM returned no search queries');

    // Step 2: Discover competitors via product-type-aware strategy
    const competitors = await discoverCompetitors(
      queries.slice(0, 3),
      productType
    );

    // Emit early — client shows progress while step 3 runs (~15–30 s)
    emit({ type: 'competitors', data: competitors });

    // Step 3: Analyze landscape and generate 3 grounded ideas
    const analysisCompletion = await openai.chat.completions.create({
      model: AI_MODEL,
      messages: buildAnalysisMessages(
        prompt,
        competitors,
        productType,
        difficulty
      ),
      temperature: 0.7,
      max_tokens: 4500,
      response_format: { type: 'json_object' },
    });

    const rawAnalysis = analysisCompletion.choices[0]?.message?.content;
    if (!rawAnalysis) throw AppError.ai('LLM returned empty response');
    let analysisJson: unknown;
    try {
      analysisJson = JSON.parse(rawAnalysis);
    } catch {
      throw AppError.ai('LLM returned invalid JSON');
    }

    const parsed = GenerateLLMOutputSchema.safeParse(analysisJson);
    if (!parsed.success) {
      throw AppError.invalidAiResponse(
        'Failed to generate ideas. Please try again.'
      );
    }

    const result: GenerateResponse = {
      ...parsed.data,
      competitors,
      marketContext: {
        ...parsed.data.marketContext,
        competitorsFound: competitors.length,
      },
    };

    emit({ type: 'done', data: result });
  });
};
