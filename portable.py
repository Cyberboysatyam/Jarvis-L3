"""Portable v1 data contract and deterministic local search; no platform IO."""
import re
import unicodedata
from collections import Counter

VERSION = 1
PORTABLE_KINDS = {"note": 8000, "todo": 240, "remember": 500, "timer": 5}
MAX_DOCUMENT_CHARS = 160_000
MAX_RESULT = 6

def checked_text(value, limit, *, allow_lines=True):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f"Enter non-empty text, at most {limit} characters.")
    if any(unicodedata.category(c) in ("Cs", "Cc") and (not allow_lines or c not in "\r\n\t") for c in value):
        raise ValueError("Unsupported control characters.")
    if any(unicodedata.bidirectional(c) in ("LRE","RLE","LRO","RLO","PDF","LRI","RLI","FSI","PDI") for c in value):
        raise ValueError("Unsupported invisible direction changes.")
    return value.strip()

def workflow(raw):
    """JSON-compatible versioned document shared by future platform adapters."""
    if not isinstance(raw, dict) or set(raw) != {"version","name","steps"} or type(raw["version"]) is not int or raw["version"] != VERSION:
        raise ValueError("Unsupported workflow format.")
    name = checked_text(raw["name"], 64, allow_lines=False)
    if not isinstance(raw["steps"], list) or not 1 <= len(raw["steps"]) <= 8:
        raise ValueError("Add between one and eight steps.")
    steps = []
    for step in raw["steps"]:
        if not isinstance(step, dict) or set(step) != {"kind","value"} or not isinstance(step["kind"], str) or step["kind"] not in PORTABLE_KINDS:
            raise ValueError("This workflow supports only notes, tasks, memories and timers.")
        k = step["kind"]
        value = checked_text(step["value"], PORTABLE_KINDS[k], allow_lines=k in ("note", "remember"))
        if k == "timer" and (not re.fullmatch(r"[0-9]{1,5}", value) or not 5 <= int(value) <= 86400):
            raise ValueError("Timer duration must be 5 to 86400 seconds.")
        steps.append({"kind": k,"value": value})
    return {"version":VERSION,"name":name,"steps":steps}

def terms(text):
    # Preserve combining marks, including Devanagari vowel signs.
    text = unicodedata.normalize("NFKC", text).casefold()
    out, word = [], []
    for char in text:
        if char.isalnum() or (word and unicodedata.category(char).startswith("M")):
            word.append(char)
        elif word:
            out.append("".join(word)); word=[]
    if word: out.append("".join(word))
    return out

def text_chunks(text, page=None):
    # Preserve original line boundaries and quote exact source text.
    lines=text.splitlines()
    for index,line in enumerate(lines,1):
        for offset in range(0,len(line),700):
            segment=line[offset:offset+700]
            if segment.strip():
                yield {"page":page,"line":index,"text":segment}

def search_chunks(query, chunks):
    query=checked_text(query, 300, allow_lines=False)
    stop={"what","is","the","a","an","of","in","and","to","on","me","tell","about","please","how","does","do","for","ka","ki","ke","hai","kya","batao","aur","mein"}
    tokens=set(terms(query))
    useful=tokens-stop
    if useful: tokens=useful
    if not tokens: raise ValueError("Enter words to search.")
    ranked=[]
    for chunk in chunks:
        seen=Counter(terms(chunk["text"]))
        overlap=tokens & seen.keys()
        if not overlap: continue
        score=len(overlap)*3 + sum(min(seen[t],2) for t in overlap)
        if query.casefold() in chunk["text"].casefold(): score+=6
        ranked.append((score, chunk))
    ranked.sort(key=lambda p:(-p[0],p[1]["name"].casefold(),p[1]["page"] or 0,p[1]["line"]))
    return [dict(chunk,score=score) for score,chunk in ranked[:MAX_RESULT]]
