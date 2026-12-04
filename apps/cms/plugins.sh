#!/bin/bash

# Load variables from .env
set -a
[ -f .env ] && source .env
set +a

pnpm add @strapi/provider-upload-cloudinary \
  @strapi/plugin-documentation \
  @strapi/plugin-sentry \
  strapi-plugin-preview-button \
  @strapi/plugin-color-picker \
  strapi-plugin-preview-button \
  strapi-plugin-navigation \
  strapi-plugin-duplicate-button \
  strapi-plugin-config-sync \
  strapi-plugin-publisher \
  strapi-phone-validator-5 \
  @strapi-community/cloudinary-media-library \
  strapi-plugin-sortable-entries \
  strapi-plugin-sortable-list \
  @webbycrown/advanced-fields \
  strapi-plugin-icons-field \
  @strapi-community/plugin-rest-cache \
  @strapi-community/plugin-redis \
  @strapi-community/provider-rest-cache-redis

if [ -f "icons.sh" ]; then
  chmod +x ./icons.sh && source ./icons.sh
fi

pnpm i --ignore-workspace

NODE_OPTIONS=--max_old_space_size=4096 pnpm build
