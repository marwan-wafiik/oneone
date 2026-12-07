from __future__ import annotations

import html
import re

ARABIC_DIACRITICS_RE = re.compile(r"[\u0617-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]")
TATWEEL_RE = re.compile(r"\u0640+")
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
NON_WORD_RE = re.compile(r"[^\w\s\u0600-\u06FF]+")
MULTI_SPACE_RE = re.compile(r"\s+")

ARABIC_INDIC_MAP = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")

URGENCY_KEYWORDS_AR = [
    "خطر",
    "خطير",
    "عاجل",
    "فورا",
    "كارثه",
    "انهيار",
    "غرق",
    "حادث",
    "حوادث",
    "حريق",
    "كهرباء",
    "مكشوفه",
    "مدرسه",
    "مستشفي",
    "اطفال",
    "مسدود",
    "طوارئ",
    "تسريب",
    "صحي",
    "مجاري",
]

URGENCY_KEYWORDS_EN = [
    "critical",
    "urgent",
    "danger",
    "dangerous",
    "collapse",
    "flood",
    "flooding",
    "accident",
    "fire",
    "exposed",
    "wire",
    "school",
    "hospital",
    "children",
    "blocked",
    "emergency",
    "sewage",
    "deep",
]


def normalize_arabic(text: str) -> str:
    """
    Canonical Arabic + bilingual normalization used identically during
    complaint NLP training (notebook 03) and inference.
    """
    if not text:
        return ""
    s = str(text).strip()
    s = URL_RE.sub(" ", s)
    s = s.translate(ARABIC_INDIC_MAP)
    s = ARABIC_DIACRITICS_RE.sub("", s)
    s = TATWEEL_RE.sub("", s)
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ٱ", "ا")
    s = s.replace("ى", "ي").replace("ئ", "ي").replace("ؤ", "و")
    s = s.replace("ة", "ه")
    s = s.lower()
    s = NON_WORD_RE.sub(" ", s)
    s = MULTI_SPACE_RE.sub(" ", s).strip()
    return s


def sanitize_text(text: str, max_len: int = 2000) -> str:
    """Strip unsafe control characters and HTML tags to prevent stored XSS."""
    if not text:
        return ""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(text))
    cleaned = html.escape(cleaned.strip(), quote=False)
    return cleaned[:max_len]


def extract_urgency_features(text: str) -> dict[str, int]:
    norm = normalize_arabic(text)
    ar_hits = sum(1 for kw in URGENCY_KEYWORDS_AR if kw in norm)
    en_hits = sum(1 for kw in URGENCY_KEYWORDS_EN if kw in norm)
    return {
        "urgency_ar_count": ar_hits,
        "urgency_en_count": en_hits,
        "urgency_keyword_count": ar_hits + en_hits,
        "text_length": len(norm),
    }
