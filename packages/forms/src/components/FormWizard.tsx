import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@aazucena/utils';
import { Button } from '@aazucena/ui';
import { useEasterEggChallenge } from '../hooks/useEasterEggChallenge';

export interface FormStep {
  id: string;
  title: string;
  component: React.ReactNode;
  isValid?: boolean;
}

export interface FormWizardProps {
  steps: FormStep[];
  onComplete: () => Promise<void>;
  isSubmitting?: boolean;
  className?: string;
  showChallenge?: boolean;
}

/**
 * FormWizard
 * A reusable multi-step form orchestrator with built-in AI challenge support.
 */
export function FormWizard({
  steps,
  onComplete,
  isSubmitting = false,
  className,
  showChallenge = true,
}: FormWizardProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const { activeChallenge, isCompleted: isChallengeDone } = useEasterEggChallenge();

  const isLastStep = currentStepIndex === steps.length - 1;
  const currentStep = steps[currentStepIndex];

  const handleNext = () => {
    if (!isLastStep) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      onComplete();
    }
  };

  const handleBack = () => {
    setCurrentStepIndex((prev) => prev - 1);
  };

  return (
    <div className={cn('space-y-8', className)}>
      {/* Progress Indicator */}
      <div className="mb-12 flex items-center justify-between">
        {steps.map((step, idx) => (
          <div key={step.id} className="relative flex flex-1 flex-col items-center">
            <div
              className={cn(
                'z-10 flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all duration-500',
                idx <= currentStepIndex
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {idx + 1}
            </div>
            <span className="mt-2 hidden text-[10px] font-medium tracking-widest uppercase md:block">
              {step.title}
            </span>
            {/* Line connector */}
            {idx < steps.length - 1 && (
              <div
                className={cn(
                  'absolute top-4 left-1/2 -z-0 h-[2px] w-full transition-all duration-500',
                  idx < currentStepIndex ? 'bg-primary' : 'bg-muted',
                )}
              />
            )}
          </div>
        ))}
      </div>

      {/* Step Content */}
      <div className="relative min-h-[300px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep?.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.3 }}
          >
            {currentStep?.component}

            {/* Injected AI Challenge before last step if enabled */}
            {showChallenge && isLastStep && !isChallengeDone && activeChallenge && (
              <div className="animate-pulse-subtle mt-8 rounded-2xl border border-primary/20 bg-accent/50 p-6">
                <h4 className="mb-2 text-xs font-black tracking-widest text-primary uppercase">
                  Security Verification: {activeChallenge.label}
                </h4>
                <p className="mb-4 text-sm text-muted-foreground">{activeChallenge.hint}</p>
                <div className="flex items-center gap-2 text-[10px] font-bold text-warning dark:text-warning">
                  <span className="h-2 w-2 animate-ping rounded-full bg-warning" />
                  Interaction Required to Unlock Submission
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Navigation Actions */}
      <div className="flex items-center justify-between border-t border-border pt-8">
        <Button
          variant="outline"
          onClick={handleBack}
          disabled={currentStepIndex === 0 || isSubmitting}
        >
          Back
        </Button>

        <Button
          onClick={handleNext}
          disabled={
            isSubmitting ||
            (isLastStep && showChallenge && !isChallengeDone) ||
            currentStep?.isValid === false
          }
          className="min-w-[120px]"
        >
          {isSubmitting ? 'Processing...' : isLastStep ? 'Submit' : 'Next Step'}
        </Button>
      </div>
    </div>
  );
}
