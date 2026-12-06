import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { applyPreset, ANIMATION_PRESETS, staggerFadeIn } from '@aazucena/animations';

/**
 * ## Engineering Standards
 * - **GSAP Integration:** Uses GSAP for high-performance, imperative animations via standardized presets.
 * - **Reusable Presets:** Provides a collection of standard animation presets for consistent motion across the app.
 * - **Performance:** GPU-accelerated animations using `y`, `x`, and `opacity`.
 */
const meta = {
  title: 'Animations/GSAP/Presets',
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs', 'no-vitest'],
} satisfies Meta;

export default meta;

const AnimationBox = ({
  preset,
  name,
}: {
  preset: keyof typeof ANIMATION_PRESETS;
  name: string;
}) => {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (boxRef.current) {
      // Apply preset animation
      applyPreset(boxRef.current, preset, { delay: 0.5 });
    }
  }, [preset]);

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        ref={boxRef}
        className="flex h-24 w-24 items-center justify-center rounded-card bg-signal font-bold text-signal-foreground"
      >
        Box
      </div>
      <span className="font-mono text-sm text-muted-foreground">{name}</span>
      <button
        onClick={() => {
          gsap.set(boxRef.current, { clearProps: 'all' });
          applyPreset(boxRef.current, preset);
        }}
        className="rounded bg-panel-raised px-3 py-1 text-xs text-foreground transition-colors hover:bg-panel-raised"
      >
        Replay
      </button>
    </div>
  );
};

export const FadeIn: StoryObj = {
  render: () => <AnimationBox preset="fadeIn" name="fadeIn" />,
};

export const SlideInLeft: StoryObj = {
  render: () => <AnimationBox preset="slideInLeft" name="slideInLeft" />,
};

export const SlideInRight: StoryObj = {
  render: () => <AnimationBox preset="slideInRight" name="slideInRight" />,
};

export const SlideInUp: StoryObj = {
  render: () => <AnimationBox preset="slideInUp" name="slideInUp" />,
};

export const SlideInDown: StoryObj = {
  render: () => <AnimationBox preset="slideInDown" name="slideInDown" />,
};

export const ScaleIn: StoryObj = {
  render: () => <AnimationBox preset="scaleIn" name="scaleIn" />,
};

export const StaggeredGroup: StoryObj = {
  render: () => {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (containerRef.current) {
        const children = containerRef.current.querySelectorAll('.stagger-item');
        staggerFadeIn(Array.from(children), 0.1);
      }
    }, []);

    return (
      <div className="flex flex-col items-center gap-6">
        <div ref={containerRef} className="flex gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="stagger-item flex h-16 w-16 items-center justify-center rounded-control bg-warning font-bold text-foreground"
            >
              {i}
            </div>
          ))}
        </div>
        <button
          onClick={() => {
            const children = containerRef.current?.querySelectorAll('.stagger-item');
            if (children) {
              gsap.set(children, { clearProps: 'all' });
              staggerFadeIn(Array.from(children), 0.1);
            }
          }}
          className="rounded-control bg-panel-raised px-4 py-2 text-sm text-foreground transition-colors hover:bg-panel-raised"
        >
          Replay Stagger
        </button>
      </div>
    );
  },
};
