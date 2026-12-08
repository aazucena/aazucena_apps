import json

from scripts.perf.fakes import FAKE_DOCS, REWRITE_TEXT, install_fakes

from tests.test_brain_streaming import run, stream_brain  # noqa: F401


def doc(title, distance):
    return {**FAKE_DOCS[0], "title": title, "content": f"content of {title}", "distance": distance}


def setup(brain, retriever, first, second):
    """Fake retriever that returns docs per query and records each query."""
    queries = []
    seen = []

    async def find(query, *a, **k):
        queries.append(query)
        return [dict(d) for d in (second if query == REWRITE_TEXT else first)]

    install_fakes(brain, retriever, 0)
    retriever.find_relevant_docs = find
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
    return queries, seen


def retrieval_observation(steps):
    for a, k in steps:
        if a[3] == "RETRIEVE_CONTEXT":
            return json.loads(k["observation"])
    raise AssertionError("no RETRIEVE_CONTEXT step")


def answer_prompt(seen):
    return [p for p in seen if "--- DOCS ---" in p][0]


async def test_close_passages_never_retry(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    queries, _ = setup(brain, brain_module.retriever, [doc("first", 0.2)], [doc("second", 0.1)])
    await run(brain)
    assert len(queries) == 1
    obs = retrieval_observation(steps)
    assert obs["retried"] is False and obs["rewritten_query"] is None


async def test_retry_keeps_the_closer_result(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    queries, seen = setup(brain, brain_module.retriever, [doc("first", 0.9)], [doc("second", 0.3)])
    await run(brain)
    assert len(queries) == 2 and queries[1] == REWRITE_TEXT
    prompt = answer_prompt(seen)
    assert "second" in prompt and "first" not in prompt
    obs = retrieval_observation(steps)
    assert obs["retried"] is True and obs["rewritten_query"] == REWRITE_TEXT
    assert obs["nearest_distance"] == 0.3


async def test_farther_retry_keeps_the_first(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    queries, _ = setup(brain, brain_module.retriever, [doc("first", 0.9)], [doc("second", 0.95)])
    await run(brain)
    assert len(queries) == 2
    obs = retrieval_observation(steps)
    assert obs["nearest_distance"] == 0.9
    assert obs["retried"] is True
    assert [d["title"] for d in obs["retrieved_documents"]] == ["first"]


async def test_at_most_one_retry(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    queries, _ = setup(brain, brain_module.retriever, [doc("first", 0.95)], [doc("second", 0.95)])
    await run(brain)
    assert len(queries) == 2
    assert retrieval_observation(steps)["nothing_close"] is True


async def test_rewriter_failure_keeps_the_first(stream_brain):
    brain, steps, _ = stream_brain
    from app.core import brain as brain_module

    queries, _ = setup(brain, brain_module.retriever, [doc("first", 0.9)], [doc("second", 0.1)])
    fake = brain._llm

    class FailsOnRewrite:
        def bind(self, **k):
            return self

        def __getattr__(self, attr):
            return getattr(fake, attr)

        async def ainvoke(self, messages, *a, **k):
            if isinstance(messages, list) and "Query Rewriter" in str(messages[0].content):
                raise RuntimeError("rewriter down")
            return await fake.ainvoke(messages, *a, **k)

    brain._llm = FailsOnRewrite()
    await run(brain)
    assert len(queries) == 1
    obs = retrieval_observation(steps)
    assert obs["retried"] is False and obs["rewritten_query"] is None
