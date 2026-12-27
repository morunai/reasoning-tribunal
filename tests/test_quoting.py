"""Finding words and numbers in the input: what must not match matters more than what does."""

from decimal import Decimal

import pytest

from reasoning_tribunal.contracts import Case
from reasoning_tribunal.quoting import Sources, as_written, numbers, occurs, strangers, substantial


def sources(text):
    return Sources(Case(question="Synthetic?", context=text))


def supports(text, value, tag=""):
    return occurs({(Decimal(value), tag)}, numbers(text))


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


@pytest.mark.parametrize(
    "text",
    [
        "x86 IPv6 OAuth2 k8s p95 S3 B2B v1.2.3",
        "GPT-4, HTTP/2 and COVID-19.",
        "(GPT-4o)",
        "F1 and mock_2's S2",
    ],
)
def test_digits_in_names_are_not_numbers(text):
    assert strangers(text, set()) == [] and numbers(text) == set()


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("Research shows 87% of couples separate within 18 months.", ["87%", "18"]),
        (
            "USD500, $20, 5kg, 30-minute, 3-6 months, 50/50",
            ["500", "20", "5kg", "30", "3", "6", "50"],
        ),
        ("On 2024-05-01, HTTP 503", ["2024", "05", "01", "503"]),
        ("couples separate\u201487 of them", ["87"]),
        ("p95% of them", ["95%"]),
        ("87% and then 87% again", ["87%"]),
    ],
)
def test_standalone_numbers_are_listed_as_written(text, found):
    assert strangers(text, set()) == found


def test_honest_repetition_is_not_flagged():
    known = numbers(
        "We were together for six years, about 40 percent of the time apart, and paid 5k."
    )
    assert strangers("After 6 years, 40% of it apart, 5,000 paid.", known) == []


@pytest.mark.parametrize(
    ("text", "five"),
    [("năm ngoái", False), ("hai năm trước", False), ("năm người", True), ("năm %", True)],
)
def test_the_vietnamese_word_for_year_is_not_five(text, five):
    values = {value for value, _ in numbers(text)}
    assert (Decimal(5) in values) is five


def test_a_spaced_k_is_not_a_thousand():
    assert supports("5k", "5000") and not supports("5 k", "5000") and supports("5 k", "5")


def test_two_words_bind_only_as_a_whole_sentence():
    text = sources("Anh ấy đi rồi. Tôi sợ. Tôi buồn lắm.\nI left. Then on Friday. it rained")
    assert text.locate("Tôi sợ.") and text.locate("Tôi sợ")
    for fragment in ("Tôi buồn", "đi rồi.", "on Friday.", "I left"):
        assert not text.locate(fragment) or fragment == "I left"
    assert text.locate("I left.")


@pytest.mark.parametrize(
    ("text", "quote", "sentence", "before"),
    [
        (
            "I do not... think he hates me at all.",
            "think he hates me at all",
            "I do not... think he hates me at all.",
            None,
        ),
        (
            "I do not\u2026 Think he hates me at all.",
            "Think he hates me at all",
            "I do not\u2026 Think he hates me at all.",
            None,
        ),
        (
            "Well. I am not, as Dr. Smith said, sure he would leave me. So.",
            "sure he would leave me",
            "I am not, as Dr. Smith said, sure he would leave me.",
            None,
        ),
        (
            "I never said, e.g. He hates me now.",
            "He hates me now",
            "I never said, e.g. He hates me now.",
            None,
        ),
        (
            "It is not true at 5 p.m. that he hates me.",
            "that he hates me",
            "It is not true at 5 p.m. that he hates me.",
            None,
        ),
        (
            "One. It is not true that\n\nhe hates me at all.",
            "he hates me at all.",
            None,
            "One. It is not true that",
        ),
        (
            "It is not true that\nhe hates me at all.",
            "he hates me at all.",
            "It is not true that he hates me at all.",
            None,
        ),
    ],
)
def test_what_a_quote_cuts_off_is_shown(text, quote, sentence, before):
    [place] = sources(text).locate(quote)
    assert (place["sentence"], place["before"]) == (sentence, before)


@pytest.mark.parametrize(
    ("text", "given", "found"),
    [
        ("It is 5 MW.", "It is 5 mW.", ["5 MW"]),
        ("It is 5mW.", "It is 5 mW.", []),
        ("It is 5 milliwatts.", "It is 5 mW.", []),
        ("It is 5.", "It is 5 mW.", []),
        ("It is 5 mW.", "It is 5.", []),
        ("It took 5 months.", "It took 5 years.", ["5 months"]),
        ("After 6 years", "sau 6 năm", []),
        ("a 30-minute talk", "talked for 30 min", []),
        ("It cost 5000000.", "It cost 5m.", ["5000000"]),
        ("It cost 5 million.", "It cost 5m.", ["5 million"]),
        ("It cost $500.", "It cost 500 dollars.", []),
        ("It cost $500.", "It cost €500.", ["500"]),
        ("INR987 is due.", "Nothing is due.", ["987"]),
        ("INR987 is due.", "Go to room 987.", []),
        ("ID987, USD-50, top 5", "Nothing.", ["987", "50", "5"]),
        ("INR98 is due.", "Nothing is due.", ["98"]),
        ("It runs at 5rpm.", "It runs at 5gpm.", ["5rpm"]),
        ("GPT-4 and x86", "Nothing.", []),
    ],
)
def test_a_unit_is_part_of_its_number(text, given, found):
    assert strangers(text, numbers(given)) == found


@pytest.mark.parametrize("text", ["Denied.", "Denied", "\n\nDenied.\n"])
def test_a_short_whole_source_can_be_quoted(text):
    assert sources(text).locate("Denied.") or text == "Denied"
    [place] = sources(text).locate("Denied")
    assert place["sentence"] is None


def test_a_whole_line_can_be_quoted_but_not_a_word_of_it():
    text = sources("Status\nApproved by Lin\nDone")
    assert text.locate("Status") and text.locate("approved by lin") and text.locate("Done")
    assert text.locate("Approved") == [] and text.locate("Lin") == [] and text.locate("...") == []


@pytest.mark.parametrize(
    ("typed", "same"),
    [
        ("“It’s – fine”", True),
        ('"It\'s  -\nfine"', True),
        ('"it\'s - fine"', False),
        ('"Its - fine"', False),
        ('"It\'s - fíne"', False),
    ],
)
def test_only_typography_and_spacing_are_no_alteration(typed, same):
    assert (as_written(typed) == as_written('"It\'s - fine"')) is same


def test_every_occurrence_is_shown_in_the_sources_own_words():
    text = sources("I think Lin Wants me out. Well.\nLin  wants\nme out.")
    first, second = text.locate("lin wants me out.")
    assert (first["text"], second["text"]) == ("Lin Wants me out.", "Lin wants me out.")
    assert first["sentence"] == "I think Lin Wants me out." and second["sentence"] is None
    assert first["altered"] and second["altered"]


def test_source_text_survives_normalization_that_changes_lengths():
    raw = "Trước đó: Straße № ½ ﬁn (thật)."
    text = sources(raw)
    assert text.locate("trước đó: STRASSE no ½ fin (thật).")[0]["text"] == raw
    assert text.locate("straße № ½ ﬁn (thật)")[0]["text"] == "Straße № ½ ﬁn (thật)"


def test_a_phrase_repeated_without_end_is_listed_in_part():
    assert len(sources("over and over again " * 5000).locate("over and over again")) == 50


@pytest.mark.parametrize(
    ("text", "quote"),
    [
        ("<5 mW is permitted.", "5 mW is permitted."),
        (">60% is required.", "60% is required."),
        ("~900 employees left.", "900 employees left."),
        ("It fell to -5 degrees overnight.", "5 degrees overnight."),
        ("The fee is $40 per month.", "40 per month."),
    ],
)
def test_a_dropped_operator_sign_or_currency_counts_as_cut(text, quote):
    (place,) = sources(text).locate(quote)
    assert place["sentence"] and text.rstrip(".") in place["sentence"]


@pytest.mark.parametrize(
    "text", ["<5 mW is permitted.", "A well-known case - and a long one.", "It is 5-10 metres."]
)
def test_a_complete_sentence_is_still_whole(text):
    (place,) = sources(text).locate(text)
    assert place["sentence"] is None
