'use client';

import * as React from 'react';
import {
  Button,
  Slider,
  Separator,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Kbd,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@aazucena/ui';
import * as Icons from '@aazucena/icons';
import { useObjectViewer } from './context';
import type { PresetsType } from '@react-three/drei/helpers/environment-assets.js';

const ENV_PRESETS = ['city', 'night', 'warehouse', 'forest', 'sunset'] as PresetsType[];

/**
 * ObjectViewerControls - The interactive inspector panel
 */
export function ObjectViewerControls() {
  const {
    showGrid,
    setShowGrid,
    autoRotate,
    setAutoRotate,
    wireframe,
    setWireframe,
    envPreset,
    setEnvPreset,
    showStats,
    setShowStats,
    showBBox,
    setShowBBox,
    showAxes,
    setShowAxes,
    isSlowMo,
    setIsSlowMo,
    intensity,
    setIntensity,
    isCapturing,
    takeScreenshot,
    isResetting,
    resetCamera,
  } = useObjectViewer();

  return (
    <div className="absolute top-6 right-6 z-20 w-52 origin-top-right scale-95 opacity-90 transition-all duration-500 hover:scale-100 hover:opacity-100">
      <Card
        variant="cyber"
        padding="none"
        className="overflow-hidden border-cyan-500/30 shadow-[0_0_30px_rgba(6,182,212,0.1)] backdrop-blur-xl"
      >
        <CardHeader className="border-b border-cyan-500/20 bg-cyan-500/5 p-3">
          <CardTitle className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em] text-cyan-400 uppercase">
            <div className="flex items-center gap-2">
              <Icons.Cog size={12} className="animate-spin-slow" />
              Inspector_v1.2
            </div>
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-500 shadow-[0_0_8px_cyan]" />
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5 p-2.5">
          {/* Visibility Group */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={showGrid ? 'cyber' : 'ghost'}
                size="sm"
                onClick={() => setShowGrid(!showGrid)}
                className="group/btn h-8 w-full justify-between border-none px-2 shadow-none"
              >
                <div className="flex items-center">
                  <Icons.Dots size={14} className="group-hover/btn:text-cyan-400" />
                  <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">
                    Show_Grid
                  </span>
                </div>
                <Kbd className="bg-black/20 text-[8px] opacity-50">G</Kbd>
              </Button>
            </TooltipTrigger>
            <TooltipContent variant="cyber" side="left">
              Toggles coordinate floor grid
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={autoRotate ? 'cyber' : 'ghost'}
                size="sm"
                onClick={() => setAutoRotate(!autoRotate)}
                className="group/btn h-8 w-full justify-between border-none px-2 shadow-none"
              >
                <div className="flex items-center">
                  <Icons.Refresh
                    size={14}
                    className={
                      autoRotate
                        ? 'animate-spin-slow text-cyan-400'
                        : 'group-hover/btn:text-cyan-400'
                    }
                  />
                  <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">
                    Orbit_Mode
                  </span>
                </div>
                <Kbd className="bg-black/20 text-[8px] opacity-50">R</Kbd>
              </Button>
            </TooltipTrigger>
            <TooltipContent variant="cyber" side="left">
              Automatic 360° camera rotation
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={wireframe ? 'cyber' : 'ghost'}
                size="sm"
                onClick={() => setWireframe(!wireframe)}
                className="group/btn h-8 w-full justify-between border-none px-2 shadow-none"
              >
                <div className="flex items-center">
                  <Icons.Terminal size={14} className="group-hover/btn:text-cyan-400" />
                  <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">
                    Wireframe
                  </span>
                </div>
                <Kbd className="bg-black/20 text-[8px] opacity-50">W</Kbd>
              </Button>
            </TooltipTrigger>
            <TooltipContent variant="cyber" side="left">
              Toggle geometry wireframe mode
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-full justify-between border-none px-2 text-zinc-900 hover:text-cyan-400 dark:text-zinc-100"
                  >
                    <div className="flex items-center">
                      <Icons.Sun size={14} />
                      <span className="ml-2 truncate font-mono text-[9px] tracking-widest uppercase">
                        Env: {envPreset}
                      </span>
                    </div>
                    <Icons.ChevronDown size={10} className="opacity-50" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent variant="cyber" side="left">
                Select HDR lighting environment
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent variant="cyber" side="left" align="start" className="w-48">
              <DropdownMenuLabel className="px-2 py-1.5 font-mono text-[9px] tracking-widest text-zinc-500 uppercase">
                Lighting_Presets
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-cyan-500/10" />
              <DropdownMenuRadioGroup
                value={envPreset}
                onValueChange={(v) => setEnvPreset(v as PresetsType)}
              >
                {ENV_PRESETS.map((preset) => (
                  <DropdownMenuRadioItem
                    key={preset}
                    value={preset}
                    className="py-2 font-mono text-[10px] tracking-widest uppercase focus:bg-cyan-500/10 focus:text-cyan-400"
                  >
                    {preset}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Separator variant="cyber" thickness="thin" className="my-1 opacity-20" />

          {/* Performance Group */}
          <Button
            variant={showStats ? 'cyber' : 'ghost'}
            size="sm"
            onClick={() => setShowStats(!showStats)}
            className="h-8 w-full justify-start border-none px-2 shadow-none"
          >
            <Icons.Activity size={14} />
            <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">Performance</span>
          </Button>

          <Button
            variant={showBBox ? 'cyber' : 'ghost'}
            size="sm"
            onClick={() => setShowBBox(!showBBox)}
            className="h-8 w-full justify-start border-none px-2 shadow-none"
          >
            <Icons.Shield size={14} />
            <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">Hitbox_View</span>
          </Button>

          <Button
            variant={showAxes ? 'cyber' : 'ghost'}
            size="sm"
            onClick={() => setShowAxes(!showAxes)}
            className="h-8 w-full justify-start border-none px-2 shadow-none"
          >
            <Icons.Zap size={14} />
            <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">Origin_Axes</span>
          </Button>

          <Button
            variant={isSlowMo ? 'cyber' : 'ghost'}
            size="sm"
            onClick={() => setIsSlowMo(!isSlowMo)}
            className="h-8 w-full justify-start border-none px-2 shadow-none"
          >
            <Icons.ClockCircle size={14} />
            <span className="ml-2 font-mono text-[9px] tracking-widest uppercase">Slow_Motion</span>
          </Button>

          <Separator variant="cyber" thickness="thin" className="my-1 opacity-20" />

          {/* Intensity Slider */}
          <div className="flex flex-col gap-2.5 px-2 py-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="font-mono text-[8px] tracking-[0.15em] text-zinc-500 uppercase">
                Luma_Intensity
              </span>
              <span className="font-mono text-[8px] text-cyan-400">{intensity.toFixed(1)}x</span>
            </div>
            <Slider
              variant="cyber"
              min={0}
              max={3}
              step={0.1}
              value={[intensity]}
              onValueChange={([val]) => setIntensity(val!)}
              className="w-full"
            />
          </div>

          <Separator variant="cyber" thickness="thin" className="my-1 opacity-20" />

          {/* Quick Actions */}
          <div className="mb-4 flex gap-1">
            <Button
              variant={isCapturing ? 'cyber' : 'ghost'}
              size="sm"
              onClick={takeScreenshot}
              className="group/snap h-8 flex-1 border-none text-zinc-400 hover:text-cyan-400"
              title="Save PNG Screenshot"
            >
              <Icons.Camera
                size={14}
                className={`transition-transform duration-300 ${isCapturing ? 'scale-75 text-cyan-400' : 'group-hover/snap:scale-110'}`}
              />
            </Button>

            <Button
              variant={isResetting ? 'cyber' : 'ghost'}
              size="sm"
              onClick={resetCamera}
              className="group/reset h-8 flex-1 border-none text-zinc-400 hover:text-cyan-400"
              title="Reset Camera"
            >
              <Icons.Refresh
                size={14}
                className={`transition-transform duration-700 ${isResetting ? 'rotate-[360deg] text-cyan-400' : 'group-hover/reset:rotate-[-90deg]'}`}
              />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
