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
# What a fragment needs to identify a passage. A complete sentence or line needs nothing more.
MIN_WORDS, MIN_CHARACTERS = 3, 6
MAX_PLACES = 50  # occurrences kept per source; a phrase repeated more often than that is noise


def _holds_digits(char: str) -> bool:
    """A character such as ½ or ² that compatibility normalization would turn into digits."""
    return (
        ord(char) > 127
        and unicodedata.category(char) != "Nd"
        and any(c.isdigit() for c in unicodedata.normalize("NFKC", char))
    )


def normalize(text: str) -> str:
    """Ignore case, whitespace runs and typographic variants. Nothing else."""
    return _tidy(text).casefold()


def _tidy(text: str) -> str:
    """Normalization short of case, which matters for units: 5 mW is not 5 MW.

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
    return " ".join(text.split())


def as_written(text: str) -> str:
    """Two wordings count as the same quote only if they agree in everything but typography."""
    text = text.translate(_TYPOGRAPHY).replace("…", "...")
    return " ".join(unicodedata.normalize("NFC", text).split())


def _runs(run: str) -> list[str]:
    """Superscript digits form one number (¹²); fractions and circled numbers stand alone."""
    return re.findall(r"[⁰¹²³⁴-⁹₀-₉]+|.", run)


def letters(text: str) -> str:
    """What is left when case, spacing and punctuation do not count."""
    return "".join(char for char in normalize(text) if char.isalnum())


_BEARING = frozenset("<>≤≥=~≈±%$€£¥₫")


def marks(text: str) -> str:
    """Letters and digits, plus the symbols that change what a number says.

    "<5 mW" quoted as "5 mW" has every letter of its sentence and still says something else,
    so comparison, approximation, percent, currency and sign symbols count as content.
    """
    text = normalize(text)
    kept = []
    for i, char in enumerate(text):
        signed = char in "+-" and text[i + 1 : i + 2].isdigit() and not text[i - 1 : i].isalnum()
        if char.isalnum() or char in _BEARING or signed:
            kept.append(char)
    return "".join(kept)


def _spaced(char: str) -> bool:
    """Is this from a script that separates words with spaces?"""
    return ord(char) < 0x0E00 or 0x1E00 <= ord(char) <= 0x1FFF


def substantial(needle: str) -> bool:
    """Enough words, and letters or digits, to identify a passage: not dashes, not "on Friday."."""
    words = sum(1 if all(map(_spaced, word)) else len(word) for word in re.findall(r"\w+", needle))
    return words >= MIN_WORDS and sum(map(str.isalnum, needle)) >= MIN_CHARACTERS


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

# Units under one name each, so that "6 years" and "6 năm" agree and "5 years" and "5 months" do not.
# Symbols keep their case: mW and MW are nine orders of magnitude apart.
_UNIT_WORDS = {
    word: unit
    for unit, listed in {
        "year": "year years yr yrs năm",
        "month": "month months mo tháng",
        "week": "week weeks wk wks tuần",
        "day": "day days ngày",
        "hour": "hour hours h hr hrs giờ tiếng",
        "minute": "minute minutes min mins phút",
        "second": "second seconds s sec secs giây",
        "am": "am", "pm": "pm",
        "m": "metre metres meter meters mét", "km": "kilometre kilometres kilometer kilometers",
        "mile": "mile miles", "kg": "kilogram kilograms kilo kilos ký cân", "g": "gram grams",
        "L": "litre litres liter liters l lít",
        "mW": "milliwatt milliwatts", "W": "watt watts", "kW": "kilowatt kilowatts",
        "MW": "megawatt megawatts", "GW": "gigawatt gigawatts",
        "usd": "usd dollar dollars", "eur": "eur euro euros", "gbp": "gbp pound pounds",
        "vnd": "vnd đồng đ",
    }.items()
    for word in listed.split()
}  # fmt: skip
_SYMBOL = re.compile(
    r"(?:da|[numcdhkKMGTPµμ])?(?:Wh|W|Hz|Pa|eV|bps|bit|m|g|s|A|K|V|N|J|B|b|L|F|H|T|Ω|t)"
    r"(?:/(?:s|h|min|m|g|kg|L|l))?"
)
_UNIT = re.compile(r"(?P<gap>[ -]?)(?P<unit>[^\W\d_]+(?:/[^\W\d_]+)?)")
_CURRENCY = {"$": "usd", "€": "eur", "£": "gbp", "¥": "jpy", "₫": "vnd", "₹": "inr", "₩": "krw"}
_CODES = frozenset(
    "aed afn all amd ang aoa ars aud awg azn bam bbd bdt bgn bhd bif bmd bnd bob brl bsd btn bwp byn "
    "bzd cad cdf chf clp cny cop crc cup cve czk djf dkk dop dzd egp ern etb eur fjd fkp gbp gel ghs "
    "gip gmd gnf gtq gyd hkd hnl htg huf idr ils inr iqd irr isk jmd jod jpy kes kgs khr kmf kpw krw "
    "kwd kyd kzt lak lbp lkr lrd lsl lyd mad mdl mga mkd mmk mnt mop mru mur mvr mwk mxn myr mzn nad "
    "ngn nio nok npr nzd omr pab pen pgk php pkr pln pyg qar ron rsd rub rwf sar sbd scr sdg sek sgd "
    "shp sle sos srd ssp stn svc syp szl thb tjs tmt tnd top try ttd twd tzs uah ugx usd uyu uzs ves "
    "vnd vuv wst xaf xcd xof xpf yer zar zmw zwg".split()
)
# Codes that are written in lower case too, without being an English word.
_PLAIN_CODES = frozenset({"usd", "eur", "gbp", "vnd", "jpy", "cny", "inr", "aud", "chf"})
_BEFORE = re.compile(r"(?:(?P<sign>[$€£¥₫₹₩])|(?<![^\W_])(?P<code>[^\W\d_]{3}))[ -]?$")
# Names joined by a hyphen or slash, recognizable by their capitals: GPT-4, HTTP/2, COVID-19.
_NAME = re.compile(
    r"[\"'(\[]*(?=[^\W\d_]*[A-Z][^\W\d_]*[A-Z])(?P<name>[^\W\d_]+)[-/]\d{1,2}(?:\.\d+)*[a-z]*"
    r"[\"')\].,;:!?]*"
)
ANY_UNIT = "*"


def _currency(cased: str, start: int) -> str | None:
    """The currency written in front of a number: $5, USD5, INR 987."""
    match = _BEFORE.search(cased, max(0, start - 6), start)
    if match and match["sign"]:
        return _CURRENCY[match["sign"]]
    code = match["code"] if match else ""
    if code.casefold() in _CODES and (code.isupper() or code.casefold() in _PLAIN_CODES):
        return code.casefold()
    return None


def _in_a_name(text: str, start: int, end: int) -> bool:
    """Up to two digits glued to preceding letters belong to a name (IPv6, k8s, p95), as do versions.

    Longer ones are read as numbers: "ID987" and "room987" state 987.
    """
    before = re.search(r"[^\W\d]*$", text[max(0, start - 30) : start]).group()
    if not before or _PERCENT.match(text, end):
        return False
    return before == "v" or len(re.match(r"-?\d*", text[start:end]).group()) <= 2


def _unit(cased: str, end: int) -> tuple[str, int, bool]:
    """(unit, where it ends, glued). Only known units count when there is a gap."""
    match = _UNIT.match(cased, end)
    if not match:
        return "", end, False
    word, glued = match["unit"], not match["gap"]
    if glued and word.casefold() in {"st", "nd", "rd", "th"}:
        return "", end, False
    known = _UNIT_WORDS.get(word.casefold() if len(word) > 1 else word)
    if known is None and word.casefold() in _CODES and word.isupper():
        known = word.casefold()
    if _SYMBOL.fullmatch(word) and known in {None, word}:
        known = word
    if known is None and glued:
        known = word
    return (known, match.end(), glued) if known else ("", end, False)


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


def scan_numbers(text: str, cased: str) -> list[tuple[int, int, frozenset, bool, int]]:
    """(start, end, readings, written in digits, end without a separate unit) per number.

    `text` is normalized; `cased` is the same text before case folding, position for position.
    Digits that are part of a name are left out. A reading is (value, unit). "5%" and "5 million"
    are not readings of a bare 5, and "5m" is five of whatever m is, never five million.
    """
    result, position = [], 0
    while match := _NUMBER.search(text, position):
        values, end = _values(match), match.end()
        while scale := _SCALE.match(text, end):
            factor = 1000 if scale["k"] else _SCALES.get(scale["word"]) or _CJK_SCALES[scale["cjk"]]
            values = {v * factor if isinstance(v, Decimal) else f"{v}*{factor}" for v in values}
            end = scale.end()
        position = short = end
        currency = _currency(cased, match.start())
        if not currency and match["digits"] and _in_a_name(text, match.start(), match.end()):
            continue
        if percent := _PERCENT.match(text, end):
            unit, end = "%", percent.end()
            short = end
        else:
            unit, end, glued = _unit(cased, end)
            short = end if glued else short
            unit = currency or unit
        readings = {(value, unit) for value in values}
        if unit not in {"", "%"}:
            readings |= {(value, ANY_UNIT) for value in values}
        position = max(position, short)
        digits = bool(match["digits"] or match["alone"])
        result.append((match.start(), end, frozenset(readings), digits, short))
    return result


def occurs(readings, known: set) -> bool:
    """Is one of these readings known? Units have to agree only when both sides give one."""
    return any(
        reading in known
        or (reading[1] == "" and (reading[0], ANY_UNIT) in known)
        or (reading[1] not in {"", "%", ANY_UNIT} and (reading[0], "") in known)
        for reading in readings
        if reading[1] != ANY_UNIT
    )


def numbers(text: str) -> set:
    """Every reading of every number in a text, including small numbers written as words."""
    return {r for _, _, readings, _, _ in Source("", False, text).numbers for r in readings}


def strangers(text: str, known: set) -> list[str]:
    """Numbers written in digits that are not among the known readings, as they are written."""
    source, found = Source("", False, text), {}
    for start, end, readings, digits, short in source.numbers:
        if digits and not occurs(readings, known):
            # Known with another unit: then the unit is the point, so show it.
            other = any((value, ANY_UNIT) in known for value, _ in readings)
            written = source.cased[start : end if other else short]
            found[written.replace("^", " ").strip()] = None
    return list(found)


# ---------------------------------------------------------------- sources

_SENTENCE_END = re.compile(r"""[.!?。！？]["'”’»)\]]*$""")
_NOT_AN_END = re.compile(
    r"""(?:\.\.|…)["'”’»)\]]*$"""  # an ellipsis
    r"""|^["'“‘(\[]*(?:[^\W\d_]|dr|mr|mrs|ms|prof|st|jr|sr|vs|etc|cf|no|fig|sec|approx|ths|ts|gs|bs|tp"""
    r"""|e\.g|i\.e|a\.m|p\.m|u\.s)\.$""",
    re.IGNORECASE,
)
_ASKS = re.compile(r"""[?？][.!?！？"'”’»)\]]*$""")
_CONTEXT_WORDS = 40
_CONTEXT_CHARACTERS = 600


class Source:
    """One frozen text, normalized word by word so that a match can be traced back."""

    def __init__(self, name: str, is_document: bool, text: str):
        self.name, self.is_document = name, is_document
        self.starts, self.words, self.lines, parts, offset = [], [], [], [], 0
        names, cased_parts = [], []
        for number, line in enumerate(text.split("\n"), 1):
            for word in line.split():
                if part := normalize(word):
                    self.starts.append(offset)
                    self.words.append(word)
                    self.lines.append(number)
                    parts.append(part)
                    cased = _tidy(word)
                    cased_parts.append(cased if len(cased) == len(part) else part)
                    name = _NAME.fullmatch(word)
                    if name and name["name"].casefold() not in _CODES:
                        names.append(range(offset, offset + len(part)))
                    offset += len(part) + 1
        self.text, self.cased = " ".join(parts), " ".join(cased_parts)
        named = {at for span in names for at in span}
        self.numbers = [n for n in scan_numbers(self.text, self.cased) if n[0] not in named]

    def spans(self, needle: str) -> list[tuple[int, int]]:
        """Where a passage occurs. A fragment has to be long enough; a whole sentence or line not."""
        if not any(map(str.isalnum, needle)):
            return []
        found, start, enough = [], self.text.find(needle), substantial(needle)
        while start >= 0:
            end = start + len(needle)
            whole = not _splits_token(self.text, start) and not _splits_token(self.text, end)
            if whole and (enough or self._is_complete(start, end)):
                found.append((start, end))
            start = self.text.find(needle, start + 1)
        return found

    def raw(self, span: tuple[int, int]) -> str:
        """The source's own characters for a span of the normalized text."""
        first, last = self._words(span)
        words = self.words[first : last + 1]
        words[-1] = words[-1][: _cut(words[-1], span[1] - self.starts[last])]
        words[0] = words[0][_cut(self.words[first], span[0] - self.starts[first]) :]
        return " ".join(words)

    def _words(self, span) -> tuple[int, int]:
        return bisect_right(self.starts, span[0]) - 1, bisect_right(self.starts, span[1] - 1) - 1

    def _is_complete(self, start: int, end: int) -> bool:
        """Is this exactly one or more whole sentences, or whole lines, give or take punctuation?"""
        first, last = self._words((start, end))
        stop = self.starts[last] + len(normalize(self.words[last]))
        if any(c.isalnum() for c in self.text[self.starts[first] : start] + self.text[end:stop]):
            return False
        opens = first == 0 or self.lines[first - 1] < self.lines[first]
        closes = last + 1 == len(self.words) or self.lines[last + 1] > self.lines[last]
        return (opens and closes) or ((first == 0 or self._ends(first - 1)) and self._ends(last))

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
            for start, end, readings, _, _ in self.numbers
            if span[0] <= start and end <= span[1]
            for r in readings
        }

    def place(self, span: tuple[int, int]) -> dict:
        first, last = self._words(span)
        written, (sentence, whole) = self.raw(span), self._sentence(first, last, span)
        # Without its question mark a question reads as an assertion.
        question = bool(_ASKS.search(sentence)) and not _ASKS.search(written)
        return {
            "source": self.name,
            "document": self.is_document,
            "first_line": self.lines[first],
            "last_line": self.lines[last],
            "text": written,
            # The whole sentence, when the quote leaves part of it out or drops its question mark.
            "sentence": sentence if question or not whole else None,
            "question": question,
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

    def _sentence(self, first: int, last: int, span) -> tuple[str, bool]:
        """The sentence around a quote, and whether the quote covers all of its words."""
        ends = self._ends
        low, high = first, last
        while low > 0 and first - low < _CONTEXT_WORDS and not ends(low - 1):
            low -= 1
        while high + 1 < len(self.words) and high - last < _CONTEXT_WORDS and not ends(high):
            high += 1
        sentence = " ".join(self.words[low : high + 1])
        if marks(sentence) == marks(self.text[span[0] : span[1]]):
            return sentence, True
        if len(sentence) > _CONTEXT_CHARACTERS:
            # A long passage or a script without spaces: show the neighbourhood instead.
            near = max(0, span[0] - 150), min(len(self.text), span[1] + 150)
            return f"[...] {self.raw(near)} [...]", False
        cut_low = low > 0 and not ends(low - 1)
        cut_high = high + 1 < len(self.words) and not ends(high)
        sentence = ("[...] " if cut_low else "") + sentence + (" [...]" if cut_high else "")
        return sentence, False


def _cut(word: str, position: int) -> int:
    """Where in a word as written the given position of its normalized form lies."""
    whole = normalize(word)
    if position <= 0:
        return 0
    if position >= len(whole):
        return len(word)
    if len(whole) == len(word) or len(word) > 2000:
        return position
    at = next(k for k in range(1, len(word) + 1) if len(normalize(word[:k])) >= position)
    while at < len(word) and unicodedata.combining(word[at]):
        at += 1
    return at


class Sources:
    def __init__(self, case: Case):
        self.items = [
            Source("question", False, case.question),
            Source("context", False, case.context),
            *(Source(doc.name, True, doc.text) for doc in case.documents),
        ]
        self._found, self._places = {}, {}

    def spans(self, quote: str) -> list[tuple[Source, list[tuple[int, int]]]]:
        """Every occurrence of a quote, per source."""
        if quote not in self._found:
            needle = normalize(quote)
            self._found[quote] = [(s, spans) for s in self.items if (spans := s.spans(needle))]
        return self._found[quote]

    def locate(self, quote: str) -> list[dict]:
        """Every occurrence of a quote, in the source's own words."""
        if quote not in self._places:
            places = [
                s.place(span) for s, spans in self.spans(quote) for span in spans[:MAX_PLACES]
            ]
            self._places[quote] = [
                {**p, "altered": as_written(p["text"]) != as_written(quote)} for p in places
            ]
        return self._places[quote]

    def verdict(self, quote: str, document: bool | None) -> dict:
        """Is a quote cut short or altered where it counts?

        `document` says whose words it is offered as: a document's, the user's, or (None) nobody's
        in particular. The same words standing whole somewhere else do not repair a quote.
        """
        places = self.locate(quote)
        own = [p for p in places if document is None or p["document"] is document] or places
        groups = [[p for p in own if p["document"] is kind] for kind in (True, False)]
        return {
            "clipped": any(group and all(p["sentence"] for p in group) for group in groups),
            "altered": bool(own) and all(p["altered"] for p in own),
        }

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
            r for source in self.items for _, _, readings, _, _ in source.numbers for r in readings
        }
