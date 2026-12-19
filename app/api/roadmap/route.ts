import { NextRequest, NextResponse } from 'next/server';
import { openai, AI_MODEL } from '@/lib/openai';
import { buildRoadmapMessages } from '@/prompts/roadmap.prompts';
import { checkCallerLimits } from '@/lib/supabase/auth';
import { resolveCaller } from '@/lib/api/caller';
import { LIMITS } from '@/lib/rate-limit';
import { validateIdeaSize } from '@/lib/validate-input';
import { IdeaSchema, RoadmapGraphSchema } from '@/lib/schemas';
import { withErrorHandling } from '@/lib/errors/api-handler';
import { AppError } from '@/lib/errors/app-error';
import type { Idea } from '@/types';
import type { RoadmapGraph } from '@/types/roadmap.types';

export const POST = withErrorHandling(async (req: NextRequest) => {
  const caller = await resolveCaller(req);
  if (caller.isGuest) throw AppError.authRequired();

  let idea: Idea;
  try {
    const body = await req.json();
    const ideaParsed = IdeaSchema.safeParse(body?.idea);
    if (!ideaParsed.success) throw AppError.validation('Invalid idea');
    idea = ideaParsed.data as Idea;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.validation('Invalid request body');
  }

  validateIdeaSize(idea);
  await checkCallerLimits(caller, LIMITS.roadmap);

  const completion = await openai.chat.completions.create({
    model: AI_MODEL,
    messages: buildRoadmapMessages(idea),
    temperature: 0.6,
    max_tokens: 2000,
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) throw AppError.invalidAiResponse('Failed to generate roadmap.');
  let roadmapJson: unknown;
  try {
    roadmapJson = JSON.parse(raw);
  } catch {
    throw AppError.invalidAiResponse('Failed to generate roadmap.');
  }
  const parsed = RoadmapGraphSchema.safeParse(roadmapJson);

  if (!parsed.success) {
    throw AppError.invalidAiResponse('Failed to generate roadmap.');
  }

  return NextResponse.json(parsed.data as RoadmapGraph);
});
