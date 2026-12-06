'use client';

import React, { useEffect } from 'react';
import { Button, Panel } from '@aazucena/ui';
import { PageHeader } from '@/components/common/PageHeader';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('ROOT_LAYOUT_EXCEPTION:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-background p-6 text-foreground">
      <PageHeader title="SYSTEM_FAULT" meta="ROOT_LAYOUT" />
      <Panel label="FAULT // ROOT_LAYOUT" status="alert" className="max-w-xl">
        <p className="font-mono text-sm break-words text-muted-foreground">{error.message}</p>
        <div className="pt-2">
          <Button onClick={reset}>Retry</Button>
        </div>
      </Panel>
    </div>
  );
}
