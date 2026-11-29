"""Manual live smoke test: calls the real Voyage and gateway APIs, run only on the owner's go."""
import os
import sys

VOYAGE_API_KEY = os.getenv("VOYAGE_API_KEY")
AI_GATEWAY_API_KEY = os.getenv("AI_GATEWAY_API_KEY")

if not VOYAGE_API_KEY or not AI_GATEWAY_API_KEY:
    print("❌ Missing env vars. Run with:")
    print("   VOYAGE_API_KEY=... AI_GATEWAY_API_KEY=... python3 scripts/live_smoke.py")
    sys.exit(1)

# --- Test 1: Voyage AI embeddings ---
print("1. Testing Voyage AI (voyage-3)...")
import voyageai
vo = voyageai.Client()
result = vo.embed(["Intel Engine integration test"], model="voyage-3", input_type="document")
embedding = result.embeddings[0]
assert len(embedding) == 1024, f"Expected 1024 dims, got {len(embedding)}"
print(f"   ✅ Embedding OK — dimension: {len(embedding)}")

# --- Test 2: the engine's chat model through the AI Gateway ---
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.llm import engine_chat_model_id, get_chat_model
from langchain_core.messages import HumanMessage
print(f"2. Testing the gateway chat model ({engine_chat_model_id()})...")
llm = get_chat_model(max_tokens=32)
res = llm.invoke([HumanMessage(content="Reply with only the word: READY")])
print(f"   ✅ LLM OK — response: {res.content.strip()}")

print("\n✅ All integrations passed. Safe to deploy.")
