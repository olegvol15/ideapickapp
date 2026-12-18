import { NextRequest, NextResponse } from 'next/server';
import { openai, AI_MODEL } from '@/lib/openai';
import { buildRefineMessages } from '@/prompts/refine.prompts';
import { checkCallerLimits } from '@/lib/supabase/auth';
import { resolveCaller } from '@/lib/api/caller';
import { LIMITS } from '@/lib/rate-limit';
import { validateInstruction, validateIdeaSize } from '@/lib/validate-input';
import { IdeaSchema } from '@/lib/schemas';
import { withErrorHandling } from '@/lib/errors/api-handler';
import { AppError } from '@/lib/errors/app-error';
import type { Idea } from '@/types';

export const POST = withErrorHandling(async (req: NextRequest) => {
  const caller = await resolveCaller(req);

  let idea: Idea;
  let instruction: string;

  try {
    const body = (await req.json()) as { idea?: unknown; instruction?: unknown };
    if (!body.idea || !body.instruction) {
      throw AppError.validation('Missing idea or instruction');
    }
    const ideaParsed = IdeaSchema.safeParse(body.idea);
    if (!ideaParsed.success) throw AppError.validation('Invalid idea');
    idea = ideaParsed.data as Idea;
    if (typeof body.instruction !== 'string')
      throw AppError.validation('instruction must be a string');
    instruction = body.instruction;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.validation('Invalid request body');
  }

  validateInstruction(instruction);
  validateIdeaSize(idea);
  await checkCallerLimits(caller, LIMITS.refine);

  const completion = await openai.chat.completions.create({
    model: AI_MODEL,
    temperature: 0.6,
    max_tokens: 1500,
    response_format: { type: 'json_object' },
    messages: buildRefineMessages(idea, instruction),
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw)
    throw AppError.invalidAiResponse('Refinement failed. Please try again.');
  let refineJson: unknown;
  try {
    refineJson = JSON.parse(raw);
  } catch {
    throw AppError.invalidAiResponse('Refinement failed. Please try again.');
  }
  const parsed = IdeaSchema.safeParse(refineJson);

  if (!parsed.success) {
    throw AppError.invalidAiResponse('Refinement failed. Please try again.');
  }

  return NextResponse.json(parsed.data as Idea);
});
