'use client';

import * as React from 'react';
import { Badge, Status, StatusDot } from '@aazucena/ui';
import { useObjectViewer } from './context';
import { ANIMATION_OBJECT_REGISTRY } from '../objects/registry';

/**
 * ObjectViewerHUD - Top-left metadata and bottom-left status info
 */
export function ObjectViewerHUD() {
  const { objectKey, autoRotate, actionStatus, isSlowMo } = useObjectViewer();
  const registryEntry = ANIMATION_OBJECT_REGISTRY[objectKey];

  if (!registryEntry) return null;

  return (
    <>
      {/* Top Left: Metadata */}
      <div className="pointer-events-none absolute top-6 left-6 z-10">
        <div className="flex flex-col gap-3">
          <h2 className="text-left text-3xl font-bold tracking-tighter text-zinc-900 uppercase drop-shadow-lg dark:text-zinc-100">
            {objectKey.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
          </h2>
          <div className="flex gap-2">
            <Badge variant="cyber" size="sm" className="bg-blue-500/10">
              COST_TIER_{registryEntry.cost}
            </Badge>
            <Badge variant="cyber" size="sm" className="bg-zinc-500/10">
              LAYER: {registryEntry.layer.toUpperCase()}
            </Badge>
          </div>
        </div>
      </div>

      {/* Bottom Left: Interaction Status */}
      <div className="pointer-events-none absolute bottom-6 left-6 z-10">
        <Status variant="cyber" className="gap-3 border-none bg-transparent p-0">
          <div className="flex items-center gap-2">
            <StatusDot
              state={actionStatus ? 'loading' : autoRotate ? 'intel' : 'neutral'}
              size="xs"
              animated={!!actionStatus || autoRotate}
              pulse={!!actionStatus || autoRotate}
            />
            <span className="font-mono text-[10px] tracking-widest text-zinc-500 uppercase">
              System_Status: {actionStatus || (autoRotate ? 'Orbiting' : 'Manual_Inspect')}
              {isSlowMo && ' • SLOW_MO_ACTIVE'}
            </span>
          </div>
          <p className="ml-4 font-mono text-[9px] tracking-widest text-zinc-400 uppercase opacity-60 dark:text-zinc-600">
            [Scroll]: Zoom • [Drag]: Rotate • [R-Click]: Pan
          </p>
        </Status>
      </div>
    </>
  );
}
