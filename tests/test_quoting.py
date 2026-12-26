"""Finding words and numbers in the input: what must not match matters more than what does."""

from decimal import Decimal

import pytest

from reasoning_tribunal.contracts import Case
from reasoning_tribunal.quoting import Sources, numbers, substantial


def sources(text):
    return Sources(Case(question="Synthetic?", context=text))


def supports(text, value, tag=""):
    return (Decimal(value), tag) in numbers(text)


@pytest.mark.parametrize(
    "quote", ["-" * 12, "on Friday.", "I" + " " * 20 + "am", "... --- ... ---", "Donaudampfschiff"]
)
def test_quotes_need_real_content_after_normalization(quote):
    assert sources(f"before {quote} after").locate(quote) == []


def test_short_vietnamese_and_unspaced_quotes_are_fine():
    assert sources("Tối qua anh ấy bỏ về sớm.").locate("anh ấy bỏ về sớm")
    assert substantial("她昨天很早就离开了排练厅")


def test_the_sentence_a_quote_was_cut_from_is_shown():
    text = "First, a word.\nHe is not\nhappy with how this went. The rest is fine."
    [place] = sources(text).locate("happy with how this went")
    assert place["sentence"] == "He is not happy with how this went."
    [place] = sources(text).locate("he is NOT happy with how this went")
    assert place["sentence"] is None


def test_a_sentence_without_end_is_shown_in_part():
    [place] = sources("word " * 100 + "a rather particular phrase " + "word " * 100).locate(
        "a rather particular phrase"
    )
    assert place["sentence"].startswith("[...] word") and place["sentence"].endswith("word [...]")
    assert len(place["sentence"]) < 700


@pytest.mark.parametrize(
    ("text", "wrong"),
    [
        ("took 1½ hours", "11"),
        ("the list¹² of names", "12"),
        ("item ①② here", "12"),
        ("rose by 5%", "5"),
        ("rose by 5 percent", "5"),
        ("tăng 5 phần trăm", "5"),
        ("cost 5 million", "5"),
        ("cost 5k", "5"),
        ("giá 5 tỷ", "5"),
        ("giá 5 triệu", "5"),
        ("giá 5 nghìn", "5"),
        ("5万元", "5"),
    ],
)
def test_other_numbers_are_not_the_bare_number(text, wrong):
    assert not supports(text, wrong)


@pytest.mark.parametrize(
    ("text", "value"),
    [
        ("took 1½ hours", "1.5"),
        ("took ½ hour", "0.5"),
        ("cost 5 million", "5000000"),
        ("cost $5m", "5000000"),
        ("cost 1.5 thousand", "1500"),
        ("4.000 USD", "4000"),
        ("4,000 USD", "4000"),
        ("giá 5 nghìn tỷ", "5000000000000"),
        ("five years", "5"),
        ("twenty years", "20"),
        ("twenty-five years", "25"),
        ("ninety", "90"),
        ("ba năm", "3"),
        ("mười lăm ngày", "15"),
        ("hai mươi người", "20"),
    ],
)
def test_the_same_number_written_differently(text, value):
    assert supports(text, value)


def test_percentages_match_across_spellings():
    assert supports("5%", "5", "%") and supports("5 percent", "5", "%")
    assert supports("5 phần trăm", "5", "%")


def test_a_quote_only_supports_numbers_it_contains_whole():
    text = sources("It will cost about 5 million, which is 20% more. We waited for 1½ hours there.")
    for quote in ("It will cost about 5", "million, which is 20", "We waited for 1"):
        assert text.locate(quote) and text.numbers_in([quote]) == set()
    assert (Decimal(5_000_000), "") in text.numbers_in(["cost about 5 million"])


def test_large_hostile_text_is_scanned_quickly():
    import time

    from reasoning_tribunal.validation import known_emails

    started = time.monotonic()
    case = Case(question="Synthetic?", context="a" * 500_000 + " " + "1," * 200_000 + "-" * 200_000)
    Sources(case)
    known_emails(case)
    assert time.monotonic() - started < 5
