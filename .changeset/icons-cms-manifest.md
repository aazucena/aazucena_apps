---
'@aazucena/icons': patch
---

Adds `pnpm manifest`, which renders every offered icon through `getIconComponent` into the CMS icon list, and exports `ICON_ALIAS_NAMES` and `kebabToPascal`. Icon packages are pinned to exact versions.

Also writes `apps/cms/src/icon-field/brand-manifest.json`, every SimpleIcons brand logo (`Si*`) the resolver draws, as a second list the CMS picker loads on demand.
