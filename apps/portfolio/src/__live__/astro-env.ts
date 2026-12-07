// Stands in for Astro's `astro:env/server` under the live config. Reads the real
// environment only; no .env file is loaded, so a key must be exported by the owner.
export const getSecret = (key: string): string | undefined => process.env[key];
