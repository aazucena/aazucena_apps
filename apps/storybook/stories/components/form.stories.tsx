import type { Meta, StoryObj } from '@storybook/react-vite';
import { useForm } from '@tanstack/react-form';
import { zodValidator } from '@tanstack/zod-form-adapter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as z from 'zod';
import {
  Form,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage,
  Toaster,
  Badge,
  toast,
} from '@aazucena/ui';
import {
  ControlledInput,
  ControlledTextarea,
  ControlledCheckbox,
  FormButton,
  FormErrorSummary,
  FormDebugger,
  useStrapiFormMutation,
} from '@aazucena/forms';
import { Shield, Zap, Activity, Send } from '@aazucena/icons';

/**
 * ## Engineering Standards
 * - **Pattern:** Radix UI + TanStack Form + Zod for type-safe validation and high-performance forms.
 * - **UX:** Features integrated validation state handling, animated messages, and tactile submission feedback.
 * - **Design:** Optimized for technical configuration panels with full theme support (Cyber, Glass).
 */
const meta = {
  title: 'Components/Forms/Form',
  component: Form,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A robust form system built on top of TanStack Form. Provides a standardized structure using ControlledField components for high-density engineering UIs.',
      },
    },
  },
  tags: ['autodocs'],
} satisfies Meta<typeof Form>;

export default meta;
type Story = StoryObj<typeof meta>;

// --- SCHEMAS ---

const loginSchema = z.object({
  username: z.string().min(2, { message: 'IDENT_INVALID: Minimum 2 characters required.' }),
  password: z.string().min(8, { message: 'SECURITY_LOW: Password too short.' }),
});

const configSchema = z.object({
  node_name: z.string().min(1, 'Required'),
  enable_uplink: z.boolean().default(false),
});

// --- STORIES ---

/**
 * Standard implementation using high-level ControlledInput and FormButton components.
 */
export const Basic: Story = {
  render: () => {
    const form = useForm({
      defaultValues: { username: '', password: '' },
      validatorAdapter: zodValidator(),
      onSubmit: async ({ value }: { value: { username: string; password: string } }) => {
        toast.success(`Access Granted: ${value.username}`);
      },
    } as any);

    return (
      <div className="relative w-[400px] rounded-card border bg-card p-8">
        <Toaster />
        <div className="mb-8 flex items-center gap-3">
          <div className="rounded-control bg-primary/10 p-2 text-primary">
            <Shield size={20} />
          </div>
          <h3 className="text-xl font-black tracking-tighter uppercase">Identity_Auth</h3>
        </div>

        <Form
          form={form}
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          className="space-y-6"
        >
          <ControlledInput
            name="username"
            label="Username"
            required
            validators={{ onChange: loginSchema.shape.username }}
            {...({ placeholder: 'aazucena' } as any)}
          />

          <ControlledInput
            name="password"
            label="Access_Token"
            required
            validators={{ onChange: loginSchema.shape.password }}
            {...({ type: 'password' } as any)}
          />

          <FormButton className="mt-4 h-12 w-full rounded-full font-black tracking-widest uppercase">
            Initialize_Session
          </FormButton>
          <FormDebugger />
        </Form>
      </div>
    );
  },
};

/**
 * Technical configuration form showing Cyber variant and FormErrorSummary.
 */
const cyberQueryClient = new QueryClient();

// Inner component so that useStrapiFormMutation (which calls useQueryClient())
// executes inside the QueryClientProvider tree, not above it.
const CyberConfigFormInner = () => {
  const form = useForm({
    defaultValues: { node_name: 'US_EAST_01', enable_uplink: true },
    validatorAdapter: zodValidator(),
  } as any);

  useStrapiFormMutation('node-configs', {
    form,
    onSuccess: () => toast.success('Config Committed'),
  });

  return (
    <div className="relative w-[500px] rounded-card border border-signal/20 bg-background p-8 text-foreground">
      <Toaster />
      <div className="mb-8 flex items-center justify-between border-b border-rule pb-6">
        <div className="flex items-center gap-3">
          <Activity className="size-4 animate-pulse text-signal" />
          <span className="text-glow-cyan font-mono text-xs tracking-tighter text-signal uppercase italic">
            // NODE_CALIBRATION_v4
          </span>
        </div>
        <Badge variant="cyber">SECURE</Badge>
      </div>

      <Form
        form={form}
        variant="cyber"
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="space-y-8"
      >
        <FormErrorSummary title="Calibration_Faults" />

        <ControlledInput
          name="node_name"
          label="Identifier"
          required
          validators={{ onChange: configSchema.shape.node_name }}
          description="Assigned_Node_Alias"
        />

        <ControlledCheckbox
          name="enable_uplink"
          label="Global_Uplink"
          description="Enable real-time sync with main cluster."
          {...({
            className:
              'flex flex-row items-center justify-between rounded-card border border-signal/10 p-4 bg-signal/5',
          } as any)}
        />

        <FormButton variant="cyber" className="h-12 w-full font-black tracking-widest uppercase">
          <Zap className="mr-2 size-4" /> COMMIT_CHANGES
        </FormButton>
        <FormDebugger />
      </Form>
    </div>
  );
};

export const CyberConfig: Story = {
  render: () => (
    <QueryClientProvider client={cyberQueryClient}>
      <CyberConfigFormInner />
    </QueryClientProvider>
  ),
};

/**
 * Large format form showcasing high-level ControlledTextarea and custom validation messages.
 */
export const DetailedSubmission: Story = {
  render: () => {
    const schema = z.object({
      subject: z.string().min(5, 'Subject is too short'),
      message: z.string().min(20, 'Telemetry report requires more data'),
    });

    const form = useForm({
      defaultValues: { subject: '', message: '' },
      validatorAdapter: zodValidator(),
      onSubmit: async () => {
        toast.success('Report Transmitted');
      },
    } as any);

    return (
      <div className="relative w-[600px]">
        <Toaster />
        <Form
          form={form}
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          className="space-y-8"
        >
          <ControlledInput
            name="subject"
            label="Incident_Subject"
            required
            validators={{ onChange: schema.shape.subject }}
            {...({ placeholder: 'Brief description of the anomaly...' } as any)}
          />

          <ControlledTextarea
            name="message"
            label="Full_Telemetry_Report"
            required
            className="min-h-[200px] rounded-card"
            validators={{ onChange: schema.shape.message }}
            description="Minimum 20 characters for technical analysis."
            {...({ placeholder: 'Paste stack traces or detailed logs here...' } as any)}
          />

          <div className="flex justify-end pt-4">
            <FormButton size="lg" className="h-14 rounded-control px-12 font-black tracking-widest">
              Transmit_Report <Send className="ml-2 size-5" />
            </FormButton>
          </div>
          <FormDebugger />
        </Form>
      </div>
    );
  },
};
