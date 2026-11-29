---
'@aazucena/api': minor
---

`getProjects` and `getExperiences` take an optional `{ fresh: true }` that skips the 5-minute in-process cache. Other callers keep the cached reads.
