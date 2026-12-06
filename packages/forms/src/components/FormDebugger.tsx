'use client';

import * as React from 'react';
import { useFormInstance } from '../utils/composables';
import { motion, AnimatePresence } from 'framer-motion';
import { cn, getErrorMessage } from '@aazucena/utils';

/**
 * ## Engineering Standards
 * - **DX Pattern:** Development-only diagnostic tool for form state visualization.
 * - **Observability:** Provides a transparent view into the headless TanStack store.
 * - **Safety:** Automatically nullifies itself in production environments.
 */

/**
 * FormDebugger
 * A high-density diagnostic overlay that visualizes the entire form state.
 * Use this during development to track values, errors, and field metadata.
 */
export function FormDebugger() {
  const [isOpen, setIsOpen] = React.useState(false);
  const form = useFormInstance() as any;

  // Safety: Only render in development
  if (process.env.NODE_ENV === 'production') return null;

  return (
    <div className="fixed right-4 bottom-4 z-[9999]">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex h-8 items-center gap-2 rounded-full border px-3 text-[10px] font-bold tracking-widest uppercase shadow-lg transition-all',
          isOpen
            ? 'border-cyan-400 bg-cyan-500 text-black'
            : 'border-white/10 bg-black/80 text-white/50 hover:border-white/20 hover:text-white',
        )}
      >
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            isOpen ? 'animate-pulse bg-black' : 'bg-cyan-500',
          )}
        />
        Form_Inspect
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="absolute right-0 bottom-12 max-h-[600px] w-[400px] overflow-auto rounded-2xl border border-white/10 bg-black/95 p-6 shadow-2xl backdrop-blur-xl"
          >
            <form.Subscribe>
              {(state: any) => (
                <div className="space-y-6">
                  <section>
                    <h4 className="mb-2 text-[10px] font-black tracking-widest text-cyan-500 uppercase">
                      Values
                    </h4>
                    <pre className="rounded-lg bg-white/5 p-3 font-mono text-[10px] leading-tight text-white/70">
                      {JSON.stringify(state.values, null, 2)}
                    </pre>
                  </section>

                  <section>
                    <h4 className="mb-2 text-[10px] font-black tracking-widest text-warning uppercase">
                      Global_State
                    </h4>
                    <div className="grid grid-cols-2 gap-2 font-mono text-[9px] uppercase">
                      <div className="rounded border border-white/5 bg-white/5 p-2">
                        <span className="mb-1 block text-white/30">isDirty</span>
                        <span className={state.isDirty ? 'text-warning' : 'text-white/50'}>
                          {String(state.isDirty)}
                        </span>
                      </div>
                      <div className="rounded border border-white/5 bg-white/5 p-2">
                        <span className="mb-1 block text-white/30">isValid</span>
                        <span className={state.isValid ? 'text-success' : 'text-white/50'}>
                          {String(state.isValid)}
                        </span>
                      </div>
                      <div className="rounded border border-white/5 bg-white/5 p-2">
                        <span className="mb-1 block text-white/30">isSubmitting</span>
                        <span className={state.isSubmitting ? 'text-cyan-400' : 'text-white/50'}>
                          {String(state.isSubmitting)}
                        </span>
                      </div>
                      <div className="rounded border border-white/5 bg-white/5 p-2">
                        <span className="mb-1 block text-white/30">Attempts</span>
                        <span className="text-white">{state.submissionAttempts}</span>
                      </div>
                    </div>
                  </section>

                  <section>
                    <h4 className="mb-2 text-[10px] font-black tracking-widest text-alert uppercase">
                      Field_Meta
                    </h4>
                    <div className="space-y-2">
                      {Object.entries(state.fieldMeta).map(([name, meta]: [string, any]) => (
                        <div
                          key={name}
                          className="rounded border border-white/5 bg-white/5 p-2 font-mono text-[9px]"
                        >
                          <div className="mb-1 flex justify-between">
                            <span className="font-bold text-white">{name}</span>
                            {meta.isValidating && (
                              <span className="animate-pulse text-cyan-400">VALIDATING...</span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1 text-[8px] text-muted-foreground uppercase">
                            <span>Touched: {String(meta.isTouched)}</span>
                            <span>Dirty: {String(!meta.isPristine)}</span>
                            <span className={meta.errors.length > 0 ? 'font-bold text-alert' : ''}>
                              Errors: {meta.errors.length}
                            </span>
                          </div>
                          {meta.errors.length > 0 && (
                            <div className="mt-1 text-alert italic">
                              ↳ {getErrorMessage(meta.errors[0])}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </form.Subscribe>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
