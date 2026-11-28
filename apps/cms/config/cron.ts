import axios from 'axios';

let warnedNoSecret = false;

export default {
  /**
   * 💓 CMS HEARTBEAT
   * Pulses intel-bridge so the status page shows the CMS as up. Every five
   * minutes, inside the status page's 15-minute window, under the canonical id
   * `cms`, signed with the shared bridge secret.
   */
  '*/5 * * * *': async () => {
    const bridgeUrl = process.env.INTEL_BRIDGE_URL || 'http://aazucena-intel-bridge:3001';
    const secret = process.env.INTEL_BRIDGE_SECRET;
    if (!secret && !warnedNoSecret) {
      // A development bridge accepts unsigned pulses; a production one answers 401.
      console.warn('⚠️ [CMS] INTEL_BRIDGE_SECRET is not set: the heartbeat is unsigned.');
      warnedNoSecret = true;
    }

    try {
      await axios.post(
        `${bridgeUrl}/pulse/health`,
        {
          service: 'cms',
          status: 'UP',
          latency_ms: 0,
          message: 'CMS Core Operational',
        },
        { timeout: 5000, headers: secret ? { 'X-Bridge-Secret': secret } : {} }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('❌ [CMS] Heartbeat pulse failed:', message);
    }
  },
};
