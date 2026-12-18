import { NextRequest } from 'next/server';
import { checkCallerLimits } from '@/lib/supabase/auth';
import { resolveCaller } from '@/lib/api/caller';
import { LIMITS } from '@/lib/rate-limit';
import { validateValidateInput } from '@/lib/validate-input';
import { runPainEvidenceValidation } from '@/services/validate-evidence.service';
import { AppError } from '@/lib/errors/app-error';
import { toErrorResponse } from '@/lib/errors/api-handler';
import { ndjsonResponse } from '@/lib/ndjson-response';
import type { ValidateRequest } from '@/types/validate.types';

export const maxDuration = 300;

export const POST = async (req: NextRequest): Promise<Response> => {
  let body: ValidateRequest;

  try {
    const caller = await resolveCaller(req);

    try {
      body = await req.json();
    } catch {
      throw AppError.validation('Invalid request body');
    }

    const { description, productType, audience, problem } = body;
    validateValidateInput(description, productType, audience, problem);
    await checkCallerLimits(caller, LIMITS.validate);
  } catch (err) {
    return toErrorResponse(err, req);
  }

  const { description, productType, audience, problem } = body;

  return ndjsonResponse(async (emit) => {
    const { result, sources } = await runPainEvidenceValidation({
      description,
      productType,
      audience,
      problem,
      onSources: (s) => emit({ type: 'sources', data: { sources: s } }),
    });
    emit({ type: 'done', data: { result, sources } });
  });
};
