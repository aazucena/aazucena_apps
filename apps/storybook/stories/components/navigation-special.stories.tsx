import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  LinkMenu,
  LinkMenuContent,
  LinkMenuDescription,
  LinkMenuExternal,
  LinkMenuHeader,
  LinkMenuIcon,
  LinkMenuItem,
  LinkMenuLabel,
  LinkMenuLink,
  LinkMenuList,
  LinkMenuTitle,
} from '@aazucena/ui';
import { TableOfContents } from '@aazucena/ui';
import { DetailNavigation } from '@aazucena/ui';
import { ArrowLink } from '@aazucena/ui';
import { GitHub as Github, Twitter } from '@aazucena/icons';

/**
 * ## Accessibility (A11y)
 * - **Semantic Links:** Uses proper anchor tags for navigation.
 * - **Visual Focus:** All interactive items have clear focus rings and hover states.
 * - **ARIA Labels:** External links and icons include descriptive labels where applicable.
 *
 * ## Engineering Status
 * - **Design:** `Verified`
 * - **Maturity:** `Stable`
 * - **Theme Support:** `Avra_v1`
 */
const meta = {
  title: 'Components/Navigation/Specialized',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'High-level navigation patterns for deep links, table of contents, and directional item-to-item movement.',
      },
    },
  },
  tags: ['autodocs', 'stable', 'a11y-verified'],
} satisfies Meta;

export default meta;

type Story = StoryObj;

/**
 * A rich set of links organized into a visual menu, ideal for sidebars or resource sections.
 */
export const LinkMenuGallery: Story = {
  render: () => (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 p-20 md:grid-cols-2">
      <LinkMenu variant="card">
        <LinkMenuHeader>
          <LinkMenuTitle>Project_Resources</LinkMenuTitle>
        </LinkMenuHeader>
        <LinkMenuList>
          <LinkMenuItem>
            <LinkMenuLink href="#">
              <LinkMenuIcon>
                <Github />
              </LinkMenuIcon>
              <LinkMenuContent>
                <LinkMenuLabel>GitHub Repository</LinkMenuLabel>
                <LinkMenuDescription>
                  View the full source code and technical documentation.
                </LinkMenuDescription>
              </LinkMenuContent>
              <LinkMenuExternal />
            </LinkMenuLink>
          </LinkMenuItem>
        </LinkMenuList>
      </LinkMenu>

      <LinkMenu variant="cyber">
        <LinkMenuHeader>
          <LinkMenuTitle>// EXTERNAL_NODES</LinkMenuTitle>
        </LinkMenuHeader>
        <LinkMenuList>
          <LinkMenuItem>
            <LinkMenuLink variant="cyber" href="#">
              <LinkMenuIcon variant="cyber">
                <Twitter />
              </LinkMenuIcon>
              <LinkMenuContent>
                <LinkMenuLabel className="font-mono text-signal">SIGNAL_STREAM</LinkMenuLabel>
                <LinkMenuDescription className="font-mono text-[10px] italic">
                  Real-time telemetry broadcasts.
                </LinkMenuDescription>
              </LinkMenuContent>
            </LinkMenuLink>
          </LinkMenuItem>
        </LinkMenuList>
      </LinkMenu>
    </div>
  ),
};

/**
 * Directional navigation for moving between adjacent items in a collection (e.g., projects, blog posts).
 */
export const DetailNavGallery: Story = {
  render: () => (
    <div className="mx-auto max-w-6xl space-y-20 p-20">
      <div className="space-y-4">
        <h4 className="text-[10px] font-black tracking-widest text-muted-foreground uppercase">
          Standard_Pattern
        </h4>
        <DetailNavigation
          basePath="/projects"
          prevItem={{ slug: 'tracing', title: 'Distributed Tracing' }}
          nextItem={{ slug: 'adaptive', title: 'Adaptive Shell' }}
        />
      </div>

      <div className="space-y-4">
        <h4 className="font-mono text-[10px] tracking-widest text-signal uppercase italic">
          // CYBER_STREAM
        </h4>
        <DetailNavigation
          variant="cyber"
          basePath="/nodes"
          prevItem={{ slug: 'node-01', title: 'PRIMARY_UPLINK' }}
          nextItem={{ slug: 'node-03', title: 'SECONDARY_BUFFER' }}
        />
      </div>
    </div>
  ),
};

/**
 * Minimalist links with animated indicators for subtle navigation actions.
 */
export const ArrowLinkGallery: Story = {
  render: () => (
    <div className="mx-auto flex max-w-6xl flex-col items-start space-y-12 p-20">
      <div className="flex items-center gap-12">
        <ArrowLink href="#">View Full Archive</ArrowLink>
        <ArrowLink variant="cyber" href="#">
          ESTABLISH_UPLINK
        </ArrowLink>
      </div>

      <div className="grid w-full grid-cols-1 gap-8 md:grid-cols-2">
        <ArrowLink variant="card" href="#">
          <h3 className="mb-2 text-2xl font-black">EXPLORE_PROJS</h3>
          <p className="text-sm text-muted-foreground">View full portfolio</p>
        </ArrowLink>
        <ArrowLink variant="card-cyber" href="#">
          <h3 className="mb-2 font-mono text-2xl italic">// READ_BLOG</h3>
          <p className="font-mono text-[10px] text-signal">NODE_TELEMETRY</p>
        </ArrowLink>
      </div>
    </div>
  ),
};

/**
 * Scroll-synchronized table of contents for long-form documentation.
 */
export const TableOfContentsExample: Story = {
  render: () => (
    <div className="mx-auto flex max-w-6xl gap-20 p-20">
      <div className="w-64 shrink-0">
        <TableOfContents containerSelector="#article-content" headerSelector="h2, h3" />
      </div>
      <div id="article-content" className="prose dark:prose-invert">
        <h2 id="1">System Architecture</h2>
        <p>Overview of the core system components.</p>
        <h3 id="1.1">Kernel Core</h3>
        <p>Details about the kernel implementation.</p>
        <h3 id="1.2">Memory Buffer</h3>
        <p>Buffer management and optimization.</p>
        <h2 id="2">Interface Fidelity</h2>
        <p>Measuring and improving UI responsiveness.</p>
        <h2 id="3">Deployment Protocol</h2>
        <p>Automated rollout and rollback procedures.</p>
      </div>
    </div>
  ),
};
