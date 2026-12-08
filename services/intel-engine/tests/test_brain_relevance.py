import json


from scripts.perf.fakes import FAKE_DOCS, install_fakes

from tests.test_brain_streaming import run, stream_brain  # noqa: F401


def doc(title, distance):
    return {**FAKE_DOCS[0], "title": title, "content": f"content of {title}", "distance": distance}


def retrieval_observation(steps):
    for a, k in steps:
        if a[3] == "RETRIEVE_CONTEXT":
            return json.loads(k["observation"])
    raise AssertionError("no RETRIEVE_CONTEXT step")


async def test_far_chunks_never_reach_the_answer(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("near", 0.2), doc("far", 0.95)])
    seen = []
    plain = brain._get_prompt

    def recording_prompt(name, fallback, *rest):
        template = plain(name, fallback, *rest)
        invoke = template.invoke

        class Recorder:
            def invoke(self, values, *a, **k):
                seen.append(str(values.get("context")))
                return invoke(values, *a, **k)

            def __getattr__(self, attr):
                return getattr(template, attr)

            def __str__(self):
                return str(template)

        return Recorder()

    brain._get_prompt = recording_prompt
    await run(brain)
    answer_prompt = [p for p in seen if "--- DOCS ---" in p][0]
    assert "near" in answer_prompt and "far" not in answer_prompt
    obs = retrieval_observation(steps)
    assert len(obs["close"]) == 1
    assert obs["nearest_distance"] == 0.2


async def test_nothing_close_recorded(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.95), doc("b", 0.96)])
    await run(brain)
    obs = retrieval_observation(steps)
    assert obs["nothing_close"] is True
    assert obs["close"] == []
