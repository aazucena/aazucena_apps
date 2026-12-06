import pytest

from app.services.architect import architect
from app.services.chronicler import chronicler
from app.services.librarian import librarian
from app.services.matching import matches_any
from app.services.sage import sage


def test_short_keyword_does_not_match_inside_a_word():
    assert not matches_any("he said hello", ["ai"])


def test_keyword_does_not_match_as_a_prefix():
    assert not matches_any("pathology", ["path"])


def test_multi_word_keyword_matches_as_a_phrase():
    assert matches_any("How does the pipeline flow?", ["how does"])
    assert matches_any("How   does it work", ["how does"])
    assert matches_any("the monorepo structure?", ["monorepo structure"])


def test_matching_ignores_case_and_punctuation():
    assert matches_any("PNPM, please", ["pnpm"])


def test_empty_keywords_match_nothing():
    assert not matches_any("anything", [])
    assert not matches_any("anything", [""])


@pytest.mark.parametrize(
    "expert, question",
    [
        (architect, "Which technologies does he use?"),
        (architect, "How is it deployed?"),
        (architect, "What are the folders?"),
        (librarian, "Show me his projects"),
        (librarian, "What skills does he have?"),
        (librarian, "Any recent posts?"),
        (librarian, "Which awards has he won?"),
        (sage, "How many visitors came?"),
        (sage, "How is it performing?"),
        (sage, "Is the site healthy?"),
        (chronicler, "Tell me about his degrees"),
        (chronicler, "Which honors did he get?"),
        (chronicler, "What are the journeys?"),
    ],
)
def test_inflected_questions_still_match(expert, question):
    assert expert.is_relevant(question)


@pytest.mark.parametrize("expert", [architect, librarian, sage, chronicler])
def test_experts_ignore_words_that_only_contain_a_keyword(expert):
    assert not expert.is_relevant("he said hello to the postman")
