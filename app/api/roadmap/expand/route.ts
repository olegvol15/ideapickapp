import { NextRequest, NextResponse } from 'next/server';
import { openai, AI_MODEL } from '@/lib/openai';
import { buildExpandMessages } from '@/prompts/roadmap.prompts';
import { checkCallerLimits } from '@/lib/supabase/auth';
import { resolveCaller } from '@/lib/api/caller';
import { LIMITS } from '@/lib/rate-limit';
import { validateExpandInput } from '@/lib/validate-input';
import { RoadmapGraphSchema } from '@/lib/schemas';
import { withErrorHandling } from '@/lib/errors/api-handler';
import { AppError } from '@/lib/errors/app-error';
import type { ExpandRequest, RoadmapGraph } from '@/types/roadmap.types';

export const POST = withErrorHandling(async (req: NextRequest) => {
  const caller = await resolveCaller(req);
  if (caller.isGuest) throw AppError.authRequired();

  let body: ExpandRequest;
  try {
    body = await req.json();
  } catch {
    throw AppError.validation('Invalid request body');
  }

  const { ideaTitle, ideaPitch, nodeId, nodeLabel, parentPath } = body;

  if (!nodeId || !nodeLabel) {
    throw AppError.validation('nodeId and nodeLabel are required');
  }

  validateExpandInput(ideaTitle, ideaPitch, nodeId, nodeLabel, parentPath);
  await checkCallerLimits(caller, LIMITS.expand);

  const completion = await openai.chat.completions.create({
    model: AI_MODEL,
    messages: buildExpandMessages(
      ideaTitle,
      ideaPitch,
      nodeId,
      nodeLabel,
      parentPath
    ),
    temperature: 0.6,
    max_tokens: 800,
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) throw AppError.invalidAiResponse('Failed to expand node.');
  let expandJson: unknown;
  try {
    expandJson = JSON.parse(raw);
  } catch {
    throw AppError.invalidAiResponse('Failed to expand node.');
  }
  const parsed = RoadmapGraphSchema.safeParse(expandJson);

  if (!parsed.success) {
    throw AppError.invalidAiResponse('Failed to expand node.');
  }

  return NextResponse.json(parsed.data as RoadmapGraph);
});
