'use client';

import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Copy,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AuthGate, useAuthGate } from '@/components/auth/AuthGate';
import { useAuth } from '@/context/auth';
import { SectionHeading } from './SectionHeading';
import { PlanSectionHeader } from './PlanSectionHeader';
import { NextMovesRoadmap } from './NextMovesRoadmap';
import { InterviewSourcesBlock } from './InterviewSourcesBlock';
import {
  buildIdeaFromValidation,
  buildWorkspaceTasks,
} from '@/lib/validate/build-workspace-from-validation';
import { setPlan } from '@/services/storage.service';
import { useWorkspaceStore } from '@/stores/workspace.store';
import type { ActionPlan, PainEvidenceResult } from '@/lib/schemas';

interface ActionPlanSectionProps {
  plan: ActionPlan;
  result: PainEvidenceResult;
  title: string;
}

const EASE = [0.16, 1, 0.3, 1] as const;
const STAGGER = 0.05;

export function ActionPlanSection({
  plan,
  result,
  title,
}: ActionPlanSectionProps) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const authGate = useAuthGate();

  const rowMotion = (index: number) => ({
    initial: reduced ? false : { opacity: 0, y: 8 },
    animate: reduced ? undefined : { opacity: 1, y: 0 },
    transition: { duration: 0.35, delay: index * STAGGER, ease: EASE },
  });

  function handleGenerateWorkspace() {
    if (!user) {
      authGate.openGate();
      return;
    }
    const idea = buildIdeaFromValidation(result, title);
    const ideaId = setPlan(idea);
    const store = useWorkspaceStore.getState();

    // Seed once — re-clicking just reopens the existing workspace.
    if (!store.todos[ideaId]?.length) {
      store.setWorkspaceIdea(ideaId, idea);
      buildWorkspaceTasks(plan).forEach((task) => store.addTask(ideaId, task));
      toast.success('Workspace created from your plan');
    }

    router.push(`/workspace/${ideaId}`);
  }

  function handleCopyScript() {
    const script = plan.interviewQuestions
      .map((question, index) => `${index + 1}. ${question}`)
      .join('\n');
    navigator.clipboard.writeText(script);
    toast.success('Interview script copied');
  }

  return (
    <div className="mt-4 flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <SectionHeading>Your Action Plan</SectionHeading>
        <p className="text-sm text-muted-foreground/70">
          Turn the evidence into your next steps.
        </p>
      </div>

      {plan.nextMoves.length > 0 && (
        <div className="flex flex-col gap-4">
          <PlanSectionHeader
            icon={ListChecks}
            label="Your next moves"
            accent="brand"
          />
          <NextMovesRoadmap moves={plan.nextMoves} />
        </div>
      )}

      {plan.unknowns.length > 0 && (
        <div className="flex flex-col gap-3">
          <PlanSectionHeader
            icon={HelpCircle}
            label="Unknowns to close"
            accent="amber"
            count={plan.unknowns.length}
            hint="Answer these before you commit"
          />
          <ol className="overflow-hidden rounded-xl border border-border bg-card/60 divide-y divide-border/50">
            {plan.unknowns.map((unknown, index) => (
              <motion.li
                key={unknown}
                {...rowMotion(index)}
                className="flex items-start gap-3 p-4 transition-colors hover:bg-amber-400/[0.05]"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/10 text-[11px] font-bold tabular-nums text-amber-400">
                  {index + 1}
                </span>
                <span className="text-[15px] leading-relaxed text-foreground/85">
                  {unknown}
                </span>
              </motion.li>
            ))}
          </ol>
        </div>
      )}

      {plan.experiments.length > 0 && (
        <div className="flex flex-col gap-3">
          <PlanSectionHeader
            icon={FlaskConical}
            label="Validate before building"
            accent="emerald"
            count={plan.experiments.length}
            hint="Cheap tests that de-risk the build"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {plan.experiments.map((experiment, index) => (
              <motion.div
                key={experiment.title}
                {...rowMotion(index)}
                className="relative flex flex-col gap-1.5 overflow-hidden rounded-xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.07] via-card/50 to-card/60 p-5 transition-colors hover:border-emerald-500/35"
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-500/10 blur-2xl"
                />
                <span className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-400/80">
                  Experiment {String(index + 1).padStart(2, '0')}
                </span>
                <p className="text-[15px] font-semibold text-foreground">
                  {experiment.title}
                </p>
                <p className="text-sm leading-relaxed text-muted-foreground/80">
                  {experiment.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {plan.interviewQuestions.length > 0 && (
        <div className="flex flex-col gap-3">
          <PlanSectionHeader
            icon={MessagesSquare}
            label="Talk to customers"
            accent="brand"
            count={plan.interviewQuestions.length}
            hint="Use this script in your first calls"
            action={
              <button
                type="button"
                onClick={handleCopyScript}
                className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy script
              </button>
            }
          />
          <ol className="overflow-hidden rounded-xl border border-border bg-card/60 divide-y divide-border/50">
            {plan.interviewQuestions.map((question, index) => (
              <motion.li
                key={question}
                {...rowMotion(index)}
                className="flex items-start gap-3.5 p-4 transition-colors hover:bg-brand/[0.04]"
              >
                <span className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-brand/20 bg-brand/10 px-1 text-[10px] font-bold tabular-nums text-brand">
                  Q{index + 1}
                </span>
                <span className="text-[15px] leading-relaxed text-foreground/85">
                  {question}
                </span>
              </motion.li>
            ))}
          </ol>
          <InterviewSourcesBlock result={result} />
        </div>
      )}

      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        <Button
          onClick={handleGenerateWorkspace}
          disabled={!title.trim()}
          className="gap-2 shadow-none hover:scale-100 hover:shadow-none active:scale-100"
        >
          <LayoutDashboard className="h-4 w-4" />
          Generate workspace
          <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="text-xs text-muted-foreground/55">
          {user
            ? 'Turns this plan into a workspace with tasks ready to go.'
            : 'Sign in to turn this plan into a workspace with tasks ready to go.'}
        </p>
      </div>

      <AuthGate open={authGate.open} onClose={authGate.closeGate} />
    </div>
  );
}
