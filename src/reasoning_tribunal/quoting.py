"""Finding quotes and numbers in the frozen input.

A match proves that the words occur, and where. It proves nothing about what they mean.
"""

import re
import unicodedata
from bisect import bisect_right
from decimal import Decimal

from .contracts import Case

# ---------------------------------------------------------------- normalization

_TYPOGRAPHY = str.maketrans(
    {
        **dict.fromkeys("‘’‚‛′", "'"),
        **dict.fromkeys("“”„‟″«»", '"'),
        **dict.fromkeys("‐‑‒–—―−", "-"),
    }
)
# What a fragment needs to identify a passage, and what a complete sentence needs ("Tôi sợ.").
FRAGMENT, SENTENCE = (3, 6), (2, 4)


def _holds_digits(char: str) -> bool:
    """A character such as ½ or ² that compatibility normalization would turn into digits."""
    return (
        ord(char) > 127
        and unicodedata.category(char) != "Nd"
        and any(c.isdigit() for c in unicodedata.normalize("NFKC", char))
    )


def normalize(text: str) -> str:
    """Ignore case, whitespace runs and typographic variants. Nothing else.

    Superscripts and fractions are fenced as ^2^ and ^1⁄2^ so they never fuse with a
    neighbouring number: "1½" must not become "11⁄2", nor "10²" become "102".
    """
    if not text.isascii():
        parts, run = [], ""
        for char in text.translate(_TYPOGRAPHY) + "\0":
            if _holds_digits(char):
                run += char
                continue
            if run:
                parts.append(
                    "^" + "^^".join(unicodedata.normalize("NFKC", r) for r in _runs(run)) + "^"
                )
                run = ""
            parts.append(char)
        text = unicodedata.normalize("NFKC", "".join(parts[:-1]))
    return " ".join(text.casefold().split())


def _runs(run: str) -> list[str]:
    """Superscript digits form one number (¹²); fractions and circled numbers stand alone."""
    return re.findall(r"[⁰¹²³⁴-⁹₀-₉]+|.", run)


def letters(text: str) -> str:
    """What is left when case, spacing and punctuation do not count."""
    return "".join(char for char in normalize(text) if char.isalnum())


def _spaced(char: str) -> bool:
    """Is this from a script that separates words with spaces?"""
    return ord(char) < 0x0E00 or 0x1E00 <= ord(char) <= 0x1FFF


def substantial(needle: str, minimum: tuple[int, int] = FRAGMENT) -> bool:
    """Enough words, and letters or digits, to identify a passage: not dashes, not "on Friday."."""
    words = sum(1 if all(map(_spaced, word)) else len(word) for word in re.findall(r"\w+", needle))
    return words >= minimum[0] and sum(map(str.isalnum, needle)) >= minimum[1]


def _splits_token(text: str, cut: int) -> bool:
    """A quote of "happy with it" must not match "unhappy with it", nor "500" match "1,500"."""
    if cut <= 0 or cut >= len(text):
        return False
    before, after = text[cut - 1], text[cut]
    return (
        (before.isalnum() and after.isalnum() and _spaced(before) and _spaced(after))
        or (before.isdigit() and after in ".," and text[cut + 1 : cut + 2].isdigit())
        or (before in ".," and after.isdigit() and text[max(0, cut - 2) : cut - 1].isdigit())
    )


# ---------------------------------------------------------------- numbers

_DIGITS = r"(?:(?<![\w.,)])-)?(?:\d+(?:[.,]\d+)*|\.\d+)"
_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
_TENS = {
    w: 10 * n
    for n, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)
}
_ENGLISH = {w: n for n, w in enumerate(_ONES)} | _TENS
_VIET = dict(zip("một hai ba bốn năm sáu bảy tám chín mười".split(), range(1, 11), strict=True))
_VIET |= {"tư": 4, "bẩy": 7}
_NUMBER = re.compile(
    rf"(?P<digits>{_DIGITS})(?: ?\^(?P<top>\d+)⁄(?P<bottom>\d+)\^)?"
    r"|\^(?P<alone>[^^]*\d[^^]*)\^"
    rf"|\b(?P<tens>{'|'.join(_TENS)})[- ](?P<unit>{'|'.join(_ONES[1:10])})\b"
    r"|\b(?P<vtens>hai|ba|bốn|năm|sáu|bảy|bẩy|tám|chín) mươi(?: (?P<vunit>mốt|một|hai|ba|bốn|tư|lăm|sáu|bảy|tám|chín))?\b"
    r"|\bmười (?P<vteen>một|hai|ba|bốn|lăm|sáu|bảy|tám|chín)\b"
    rf"|\b(?P<word>{'|'.join([*_ENGLISH, *(w for w in _VIET if w != 'năm')])})\b"
    # "năm" usually means "year"; it is five only in front of something counted.
    r"|\b(?P<five>năm)(?= ?%| (?:phần trăm|trăm|nghìn|ngàn|triệu|tỷ|tỉ|năm|tháng|tuần|ngày|giờ|tiếng|phút"
    r"|giây|người|đứa|lần|cái|con|chiếc|đồng|căn|cuốn|câu|bước|điểm|lý do)\b)"
)
_PERCENT = re.compile(r" ?(?:%|(?:percent|percentage|per cent|phần trăm|pct)\b)")
_SCALES = {
    "hundred": 100, "trăm": 100,
    "thousand": 10**3, "nghìn": 10**3, "ngàn": 10**3,
    "million": 10**6, "mn": 10**6, "triệu": 10**6, "tr": 10**6,
    "billion": 10**9, "bn": 10**9, "tỷ": 10**9, "tỉ": 10**9,
    "trillion": 10**12,
}  # fmt: skip
_CJK_SCALES = {"千": 10**3, "万": 10**4, "萬": 10**4, "亿": 10**8, "億": 10**8}
_SCALE = re.compile(
    rf"(?P<k>k)\b| ?(?:(?P<word>{'|'.join(_SCALES)})s?\b|(?P<cjk>[{''.join(_CJK_SCALES)}]))"
)
_LETTER = re.compile(r"(?P<letter>[mb])\b")  # "5m": five million, or five metres


# "USD500" is an amount. Any other digits glued to preceding letters belong to a name: IPv6, k8s.
_AMOUNT = re.compile(r"(?<![^\W_])(?:usd|eur|gbp|vnd|jpy|cny|aud|cad|chf|sgd|rs|us)$")
# Names joined by a hyphen or slash, recognizable by their capitals: GPT-4, HTTP/2, COVID-19.
_NAME = re.compile(r"[\"'(\[]*(?=[^\W\d_]*[A-Z][^\W\d_]*[A-Z])[^\W\d_]+[-/]\d[\w.]*[\"')\].,;:!?]*")


def _in_a_name(text: str, start: int, end: int) -> bool:
    before = text[max(0, start - 5) : start]
    if not before or not (before[-1].isalpha() or before[-1] == "_"):
        return False
    return not _AMOUNT.search(before) and not _PERCENT.match(text, end)


def _readings(literal: str) -> set:
    """What a literal may denote. 4,000 and 4.000 are both thousands somewhere."""
    sign, body = (-1, literal[1:]) if literal.startswith("-") else (1, literal)
    result = set()
    if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?", body):
        result.add(sign * Decimal(body.replace(",", "")))
    elif re.fullmatch(r"\d+,\d+", body):
        result.add(sign * Decimal(body.replace(",", ".")))
    if re.fullmatch(r"\d*\.?\d+", body):
        result.add(sign * Decimal(body))
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d+)?", body):
        result.add(sign * Decimal(body.replace(".", "").replace(",", ".")))
    return result or {literal}


def _values(match: re.Match) -> set:
    found = match.groupdict()
    if found["digits"]:
        values = _readings(found["digits"])
        if found["top"] and int(found["bottom"]):
            part = Decimal(found["top"]) / Decimal(found["bottom"])
            return {v + part for v in values if isinstance(v, Decimal)} or values
        return values
    if alone := found["alone"]:
        if (half := re.fullmatch(r"(\d+)⁄(\d+)", alone)) and int(half[2]):
            return {Decimal(half[1]) / Decimal(half[2])}
        return {f"^{alone}"}  # an exponent or a footnote mark is not that number
    if found["tens"]:
        return {Decimal(_TENS[found["tens"]] + _ENGLISH[found["unit"]])}
    extra = {"mốt": 1, "lăm": 5}
    if found["vtens"]:
        unit = found["vunit"]
        return {
            Decimal(
                10 * _VIET[found["vtens"]] + (extra | _VIET)[unit]
                if unit
                else 10 * _VIET[found["vtens"]]
            )
        }
    if found["vteen"]:
        return {Decimal(10 + (extra | _VIET)[found["vteen"]])}
    word = found["word"] or found["five"]
    return {Decimal((_ENGLISH | _VIET)[word])}


def scan_numbers(text: str) -> list[tuple[int, int, frozenset, bool]]:
    """(start, end, readings, written in digits) for each number in NORMALIZED text.

    Digits that are part of a name are left out. A reading is (value, tag). "5%" and "5 million" are not readings of a bare 5.
    """
    result, position = [], 0
    while match := _NUMBER.search(text, position):
        values, end, tags = _values(match), match.end(), [""]
        while scale := _SCALE.match(text, end):
            factor = 1000 if scale["k"] else _SCALES.get(scale["word"]) or _CJK_SCALES[scale["cjk"]]
            values = {v * factor if isinstance(v, Decimal) else f"{v}*{factor}" for v in values}
            end = scale.end()
        readings = set()
        if letter := _LETTER.match(text, end):
            end = letter.end()
            factor = 10**6 if letter["letter"] == "m" else 10**9
            readings = {(v * factor, "") for v in values if isinstance(v, Decimal)}
            tags = [letter["letter"]]
        elif percent := _PERCENT.match(text, end):
            end, tags = percent.end(), ["%"]
        readings |= {(value, tag) for value in values for tag in tags}
        digits = bool(match["digits"] or match["alone"])
        position = end
        if match["digits"] and _in_a_name(text, match.start(), match.end()):
            continue
        result.append((match.start(), end, frozenset(readings), digits))
    return result


def numbers(text: str) -> set:
    """Every reading of every number in a text, including small numbers written as words."""
    return {r for _, _, readings, _ in Source("", False, text).numbers for r in readings}


def strangers(text: str, known: set) -> list[str]:
    """Numbers written in digits that are not among the known readings, as they are written."""
    source = Source("", False, text)
    return list(
        dict.fromkeys(
            source.text[start:end].replace("^", " ").strip()
            for start, end, readings, digits in source.numbers
            if digits and not readings & known
        )
    )


# ---------------------------------------------------------------- sources

_SENTENCE_END = re.compile(r"""[.!?。！？]["'”’»)\]]*$""")
_NOT_AN_END = re.compile(
    r"""(?:\.\.|…)["'”’»)\]]*$"""  # an ellipsis
    r"""|^["'“‘(\[]*(?:[^\W\d_]|dr|mr|mrs|ms|prof|st|jr|sr|vs|etc|cf|no|fig|sec|approx|ths|ts|gs|bs|tp"""
    r"""|e\.g|i\.e|a\.m|p\.m|u\.s)\.$""",
    re.IGNORECASE,
)
_CONTEXT_WORDS = 40
_CONTEXT_CHARACTERS = 600


class Source:
    """One frozen text, normalized word by word so that a match can be traced back."""

    def __init__(self, name: str, is_document: bool, text: str):
        self.name, self.is_document = name, is_document
        self.starts, self.words, self.lines, parts, offset = [], [], [], [], 0
        names = []
        for number, line in enumerate(text.split("\n"), 1):
            for word in line.split():
                if part := normalize(word):
                    self.starts.append(offset)
                    self.words.append(word)
                    self.lines.append(number)
                    parts.append(part)
                    if _NAME.fullmatch(word):
                        names.append(range(offset, offset + len(part)))
                    offset += len(part) + 1
        self.text = " ".join(parts)
        named = {at for span in names for at in span}
        self.numbers = [n for n in scan_numbers(self.text) if n[0] not in named]

    def spans(self, needle: str) -> list[tuple[int, int]]:
        if not substantial(needle, SENTENCE):
            return []
        found, start, enough = [], self.text.find(needle), substantial(needle)
        while start >= 0:
            end = start + len(needle)
            whole = not _splits_token(self.text, start) and not _splits_token(self.text, end)
            if whole and (enough or self._is_sentence(start, end)):
                found.append((start, end))
            start = self.text.find(needle, start + 1)
        return found

    def _words(self, span) -> tuple[int, int]:
        return bisect_right(self.starts, span[0]) - 1, bisect_right(self.starts, span[1] - 1) - 1

    def _is_sentence(self, start: int, end: int) -> bool:
        first, last = self._words((start, end))
        stop = self.starts[last] + len(normalize(self.words[last]))
        return (
            start == self.starts[first]
            and (first == 0 or self._ends(first - 1))
            and self._ends(last)
            and not any(char.isalnum() for char in self.text[end:stop])
        )

    def _ends(self, i: int) -> bool:
        """Does word i end a sentence? Before a blank line and at the end of the text it does."""
        if i + 1 >= len(self.words) or self.lines[i + 1] > self.lines[i] + 1:
            return True
        if not _SENTENCE_END.search(self.words[i]) or _NOT_AN_END.search(self.words[i]):
            return False
        following = next((c for c in self.words[i + 1] if c.isalnum()), "")
        return self.lines[i + 1] > self.lines[i] or (
            following.isalpha() and not following.islower()
        )

    def numbers_in(self, span) -> set:
        """Numbers that lie wholly inside a passage: "about 5" does not cover "5 million"."""
        return {
            r
            for start, end, readings, _ in self.numbers
            if span[0] <= start and end <= span[1]
            for r in readings
        }

    def place(self, span: tuple[int, int]) -> dict:
        first, last = self._words(span)
        return {
            "source": self.name,
            "document": self.is_document,
            "first_line": self.lines[first],
            "last_line": self.lines[last],
            "sentence": self._sentence(first, last, span),
            "before": self._before(first),
        }

    def _before(self, first: int) -> str | None:
        """The end of the previous line, when the quote opens a paragraph after a blank line."""
        if first == 0 or self.lines[first] <= self.lines[first - 1] + 1:
            return None
        low = first - 1
        while low > 0 and self.lines[low - 1] == self.lines[first - 1] and first - low < 30:
            low -= 1
        cut = low > 0 and self.lines[low - 1] == self.lines[first - 1]
        return ("[...] " if cut else "") + " ".join(self.words[low:first])[-_CONTEXT_CHARACTERS:]

    def _sentence(self, first: int, last: int, span) -> str | None:
        """The whole sentence when the quote leaves part of it out, else None."""
        ends = self._ends
        low, high = first, last
        while low > 0 and first - low < _CONTEXT_WORDS and not ends(low - 1):
            low -= 1
        while high + 1 < len(self.words) and high - last < _CONTEXT_WORDS and not ends(high):
            high += 1
        sentence = " ".join(self.words[low : high + 1])
        if letters(sentence) == letters(self.text[span[0] : span[1]]):
            return None
        if len(sentence) > _CONTEXT_CHARACTERS:
            # A long passage or a script without spaces: show the neighbourhood instead.
            low_at, high_at = max(0, span[0] - 150), span[1] + 150
            return f"[...] {self.text[low_at:high_at]} [...]"
        cut_low = low > 0 and not ends(low - 1)
        cut_high = high + 1 < len(self.words) and not ends(high)
        return ("[...] " if cut_low else "") + sentence + (" [...]" if cut_high else "")


class Sources:
    def __init__(self, case: Case):
        self.items = [
            Source("question", False, case.question),
            Source("context", False, case.context),
            *(Source(doc.name, True, doc.text) for doc in case.documents),
        ]
        self._found = {}

    def spans(self, quote: str) -> list[tuple[Source, list[tuple[int, int]]]]:
        """Every occurrence of a quote, per source."""
        if quote not in self._found:
            needle = normalize(quote)
            self._found[quote] = [(s, spans) for s in self.items if (spans := s.spans(needle))]
        return self._found[quote]

    def locate(self, quote: str) -> list[dict]:
        """The first occurrence of a quote in each source that contains it."""
        return [source.place(spans[0]) for source, spans in self.spans(quote)]

    def numbers_in(self, quotes) -> set:
        return {
            reading
            for quote in quotes
            for source, spans in self.spans(quote)
            for span in spans
            for reading in source.numbers_in(span)
        }

    def all_numbers(self) -> set:
        return {
            r for source in self.items for _, _, readings, _ in source.numbers for r in readings
        }
