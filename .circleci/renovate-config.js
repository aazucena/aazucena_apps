// Self-hosted Renovate config, used by the `renovate` CircleCI job.
// The token comes from RENOVATE_TOKEN in the environment; never write it here.
module.exports = {
  platform: 'github',
  repositories: ['aazucena/aazucena_apps'],
  onboarding: false,
  requireConfig: 'required',
  allowedCommands: [
    '^pnpm install --no-frozen-lockfile --ignore-scripts$',
    '^pnpm --filter @aazucena/icons manifest$',
    '^pnpm --filter @aazucena/icons changeset:icons$',
  ],
};
