import { ConfigContext } from '../types/strapi';

export default ({ env }: ConfigContext) => ({
  // ========================================
  // Custom Field Plugins
  // ========================================
  'advanced-fields': {
    enabled: true,
  },
  'sortable-entries': {
    enabled: true,
  },
  'strapi-phone-validator-5': {
    enabled: true,
  },
  'strapi-plugin-sortable-list': {
    enabled: true,
  },
  // 'strapi-reservations': {
  //   enabled: true,
  // },
  'color-picker': {
    enabled: true,
  },

  // ========================================
  // API & Documentation Plugins
  // ========================================
  documentation: {
    enabled: true,
    config: {
      restrictedAccess: false, // Set to true in production with auth
      'x-strapi-config': {
        // The plugin stamps a fresh date on every dev start, so the committed file changed
        // even when the API didn't. Without it, the file changes only when the API does.
        mutateDocumentation: (draft: { info: Record<string, unknown> }) => {
          delete draft.info['x-generation-date'];
        },
      },
    },
  },

  // ========================================
  // Workflow & Publishing Plugins
  // ========================================
  'config-sync': {
    enabled: true,
    config: {
      excludedConfig: [
        'core-store.plugin_users-permissions_grant',
        'core-store.plugin_upload_metrics',
        'core-store.strapi_content_types_schema',
        'core-store.ee_information',
      ],
    },
  },
  'duplicate-button': {
    enabled: true,
  },
  navigation: {
    enabled: true,
    config: {
      additionalFields: [
        {
          name: 'label',
          type: 'string',
          label: 'Display Label',
          description: 'Custom display text (overrides title)',
          placeholder: 'Projects Portfolio',
        },
        {
          name: 'icon',
          type: 'string',
          label: 'Icon Name',
          description: 'Icon name from the icon list (e.g. "Briefcase", "ClockCircle")',
          placeholder: 'Briefcase',
        },
        {
          name: 'buttonStyle',
          type: 'string',
          label: 'Button Style',
          description: 'If set, renders as button. Options: "primary", "secondary", "outline"',
          placeholder: 'primary',
        },
        {
          name: 'description',
          type: 'string',
          label: 'Description',
          description: 'Optional description for accessibility',
        },
        {
          name: 'cssClass',
          type: 'string',
          label: 'CSS Class',
          description: 'Optional custom CSS class',
        },
      ],
      allowedLevels: 2,
    },
  },
  'preview-button': {
    enabled: true,
    config: {
      contentTypes: [
        {
          uid: 'api::page.page',
          draft: {
            url: env('FRONTEND_URL', 'http://localhost:4321') + '/preview',
            query: {
              type: 'page',
              slug: '{slug}',
            },
          },
          published: {
            url: env('FRONTEND_URL', 'http://localhost:4321') + '/{slug}',
          },
        },
      ],
    },
  },
  publisher: {
    enabled: true,
  },

  // ========================================
  // Monitoring & Error Tracking
  // ========================================
  sentry: {
    enabled: true,
    config: {
      dsn: env('NODE_ENV') === 'production' ? env('SENTRY_DSN') : null,
      sendMetadata: true,
    },
  },

  // ========================================
  // Caching & Performance
  // ========================================
  redis: {
    config: {
      settings: {
        debug: false,
        debugIORedis: false,
        redlockConfig: {
          driftFactor: 0.01,
          retryCount: 10,
          retryDelay: 200,
          retryJitter: 200,
        },
        enableRedlock: false,
        lockDelay: null,
        lockTTL: 5000,
      },
      connections: {
        default: {
          connection: {
            host: env('REDIS_HOST', '127.0.0.1'),
            port: env.int('REDIS_PORT', 6379),
            password: env('REDIS_PASSWORD', ''),
            db: env.int('REDIS_DB', 0),
          },
        },
      },
    },
  },
  'rest-cache': {
    config: {
      provider: {
        name: 'redis',
        options: {
          // The name of the connection as defined in the Redis plugin.
          connection: 'default',
          // The time to live in milliseconds. This is the maximum amount of time that an item can be in the cache before it is removed.
          ttl: 3600 * 1000,
        },
      },
    },
  },
  'cloudinary-media-library': {
    enabled: true,
    config: {
      cloudName: env('CLOUDINARY_NAME'),
      apiKey: env('CLOUDINARY_KEY'),
      encryptionKey: env('CLOUDINARY_SECRET'),
    },
  },
  upload: {
    config: {
      provider: 'cloudinary',
      providerOptions: {
        cloud_name: env('CLOUDINARY_NAME'),
        api_key: env('CLOUDINARY_KEY'),
        api_secret: env('CLOUDINARY_SECRET'),
      },
      actionOptions: {
        upload: {
          ...(env('CLOUDINARY_UPLOAD_PRESET')
            ? {
                upload_preset: env('CLOUDINARY_UPLOAD_PRESET'),
              }
            : {}),
        },
        uploadStream: {
          ...(env('CLOUDINARY_UPLOAD_PRESET')
            ? {
                upload_preset: env('CLOUDINARY_UPLOAD_PRESET'),
              }
            : {}),
        },
        delete: {},
      },
    },
  },
});
