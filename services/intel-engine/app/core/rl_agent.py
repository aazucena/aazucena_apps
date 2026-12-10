import asyncio
import json
import os
import threading
import time
import uuid
import random
import httpx
from typing import List, Dict, Any

class RLAgent:
    def __init__(self):
        # Default to host.docker.internal for local dev if analytics is on host
        self.ingest_url = os.getenv("INTERNAL_INGEST_URL", "http://host.docker.internal:8080/api/ingest")
        self.secret_key = os.getenv("INGESTION_SECRET_KEY", "dev-secret-123")
        self._client: httpx.AsyncClient | None = None
        self._pending: set[asyncio.Task] = set()

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=2.0)
        return self._client

    async def _post(self, payload: Dict[str, Any], label: str, ok_label: str) -> None:
        """POST one payload. Failures are printed, never raised."""
        try:
            headers = {"x-secret-key": self.secret_key}
            response = await self._get_client().post(self.ingest_url, json=payload, headers=headers)
            if response.status_code == 200:
                print(f"✅ [RL-Agent] {label} Ingested: {ok_label}")
            else:
                print(f"❌ [RL-Agent] {label} Ingestion failed ({response.status_code}): {response.text}")
        except Exception as e:
            print(f"❌ [RL-Agent] Error sending {label.lower()}: {e}")

    def _post_in_thread(self, payload: Dict[str, Any], label: str, ok_label: str) -> None:
        def run() -> None:
            try:
                headers = {"x-secret-key": self.secret_key}
                response = httpx.post(self.ingest_url, json=payload, headers=headers, timeout=2.0)
                if response.status_code == 200:
                    print(f"✅ [RL-Agent] {label} Ingested: {ok_label}")
                else:
                    print(f"❌ [RL-Agent] {label} Ingestion failed ({response.status_code}): {response.text}")
            except Exception as e:
                print(f"❌ [RL-Agent] Error sending {label.lower()}: {e}")

        threading.Thread(target=run, daemon=True).start()

    def _schedule(self, payload: Dict[str, Any], label: str, ok_label: str) -> None:
        """Return at once: send on the running loop, or on a thread when there is none."""
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            self._post_in_thread(payload, label, ok_label)
            return
        task = loop.create_task(self._post(payload, label, ok_label))
        self._pending.add(task)
        task.add_done_callback(self._pending.discard)

    async def drain(self, timeout_s: float = 5.0) -> None:
        """Wait for pending sends up to timeout_s, then cancel what is left.

        Loops until nothing is pending: a task that finishes during the wait
        (the truth check) can start a new send, which must be awaited too.
        """
        loop = asyncio.get_running_loop()
        deadline = loop.time() + timeout_s
        while self._pending:
            remaining = deadline - loop.time()
            if remaining <= 0:
                break
            await asyncio.wait(list(self._pending), timeout=remaining)
        still = list(self._pending)
        for task in still:
            task.cancel()
        if still:
            await asyncio.gather(*still, return_exceptions=True)

    async def aclose(self) -> None:
        if self._client is not None:
            client, self._client = self._client, None
            await client.aclose()

    def _send_ai_event(self, model: str, agent_name: str, input_tokens: int, output_tokens: int, latency_ms: int, session_id: str, trace_id: str = ""):
        print(f"📡 [RL-Agent] Attempting AI event ingestion to: {self.ingest_url}")
        payload = {
            "type": "ai_event",
            "model": model,
            "agent_name": agent_name,
            "input_tokens": int(input_tokens),
            "output_tokens": int(output_tokens),
            "latency_ms": int(latency_ms),
            "trace_id": trace_id or f"trace_{uuid.uuid4().hex[:8]}",
            "sessionId": session_id,
            "form_type": "brain_query"
        }
        
        self._schedule(payload, "AI Event", agent_name)

    async def run_simulation(self, steps: int = 10):
        """Simulates a simple trajectory and emits events."""
        trajectory_id = f"traj_{uuid.uuid4().hex[:8]}"
        session_id = str(uuid.uuid4())
        print(f"🎮 [RL-Agent] Starting Trajectory: {trajectory_id}")
        
        current_pos = [0, 0]
        goal = [3, 3]
        
        for i in range(steps):
            state = {"pos": current_pos, "goal": goal}
            
            # Simple policy: move towards goal
            if current_pos[0] < goal[0]:
                action = "MOVE_RIGHT"
                current_pos[0] += 1
            elif current_pos[1] < goal[1]:
                action = "MOVE_DOWN"
                current_pos[1] += 1
            else:
                action = "REACH_GOAL"
            
            # Reward logic
            reward = 1.0 if action == "REACH_GOAL" else -0.1
            if current_pos == goal and action != "REACH_GOAL":
                reward = 10.0
                
            self._send_step(trajectory_id, i, state, action, reward, session_id)
            print(f"   Step {i}: {action} -> {current_pos} (Reward: {reward})")
            
            if action == "REACH_GOAL":
                break
                
            time.sleep(0.5) # Simulate processing time

        print(f"🏁 [RL-Agent] Trajectory Complete: {trajectory_id}")

    def _send_step(self, trajectory_id: str, step: int, state: Dict, action: str, reward: float, session_id: str, observation: str = ""):
        print(f"📡 [RL-Agent] Attempting trajectory step ingestion to: {self.ingest_url}")
        
        # Use provided rich observation, or fallback to state dump
        final_observation = observation if observation else json.dumps(state)
        
        payload = {
            "type": "ai_trajectory",
            "trajectory_id": trajectory_id,
            "step_index": step,
            "state": state, # Keep raw state for legacy/debug
            "observation": final_observation, # NEW: Dedicated field for the flux
            "action": action,
            "reward": reward,
            "sessionId": session_id,
            "metadata": {
                "agent_version": "1.0.0",
                "env": "Intel-Brain-Logic",
                "raw_observation": len(final_observation)
            }
        }
        
        self._schedule(payload, "Trajectory Step", str(step))

    def _send_visitor_reaction(self, trajectory_id: str, visitor_hash: str, emoji: str | None,
                               action: str, meaning: str | None, tone: str | None,
                               score: float | None):
        """Log one visitor reaction or confirmation. Carries the hashed visitor id only."""
        payload = {
            "type": "visitor_reaction",
            "trajectory_id": trajectory_id,
            "visitor_hash": visitor_hash,
            "emoji": emoji,
            "action": action,
            "meaning": meaning,
            "tone": tone,
            "score": score,
        }
        self._schedule(payload, "Visitor Reaction", action)

# Global Instance
rl_agent = RLAgent()
