"""Small English, Hindi & Hinglish command grammar. Every proposed action,
including a cloud plan, passes through the same validator."""
import ast
from datetime import datetime
import math
import operator
import re
import unicodedata

from desktop import APPS, MEDIA, SITES, Problem
from providers import LIMIT

CATALOG = {'site': SITES, 'app': APPS, 'media': MEDIA}
BOUNDS = {'search': 300, 'youtube': 300, 'note': 8000, 'remember': 500, 'todo': 240}
LABELS = {'app': 'Open app', 'site': 'Visit website', 'media': 'Media control',
          'search': 'Search Google', 'youtube': 'Search YouTube', 'timer': 'Start timer',
          'note': 'Create text note', 'remember': 'Save to memory', 'todo': 'Add task',
          'status': 'Check system'}
ALIASES = {
    'calc': 'calculator', 'file explorer': 'explorer', 'files': 'explorer',
    'you tube': 'youtube', 'git hub': 'github', 'google maps': 'maps',
    'google drive': 'drive', 'google calendar': 'calendar', 'chat gpt': 'chatgpt',
    'whats app': 'whatsapp', 'यूट्यूब': 'youtube', 'यूट्यूब्': 'youtube', 'गूगल': 'google',
    'कैलकुलेटर': 'calculator', 'नोटपैड': 'notepad', 'जीमेल': 'gmail', 'पेंट': 'paint',
    'गिटहब': 'github', 'कैलकुलेटर ऐप': 'calculator',
}
MEDIA_ALIASES = {
    'mute': 'toggle mute', 'unmute': 'toggle mute', 'mute toggle': 'toggle mute',
    'play music': 'play pause', 'pause music': 'play pause', 'pause': 'play pause',
    'volume badhao': 'volume up', 'volume badha do': 'volume up', 'volume kam karo': 'volume down',
    'awaaz badhao': 'volume up', 'next song': 'next track', 'previous song': 'previous track',
}
HELP = """Try these commands, even without an API key.

• System status
• Open Notepad and open Calculator
• GitHub kholo aur 25 minute ka timer lagao
• Search for Python tutorials
• YouTube search lo-fi music
• Yaad rakho ki mujhe Hinglish pasand hai
• Show my memories
• Note: Email the project summary today
• Todo: Review the new project
• Calculate (6500 + 340) * 2
• Volume up
• Start focus mode\n• Run routine study time (after saving it)

For open-ended questions, file analysis and flexible plans, connect a provider in Settings."""


def shorten(value, limit):
    return value if len(value) <= limit else value[:limit - 1] + '…'


def text(value, limit=500, empty=False):
    if (not isinstance(value, str) or (not empty and not value.strip()) or len(value) > limit or
            any(unicodedata.category(x) in ('Cs', 'Cc') and x not in '\r\n\t' for x in value)):
        raise Problem(f'Enter valid text up to {limit:,} characters.')
    return value.strip()


def validate(steps):
    if not isinstance(steps, list) or len(steps) > LIMIT:
        raise Problem(f'Use a plan with at most {LIMIT} steps.')
    clean = []
    for step in steps:
        if not isinstance(step, dict) or set(step) != {'kind', 'value'}:
            raise Problem('Invalid step. Nothing was run.')
        k, value = step['kind'], step['value']
        if not isinstance(k, str) or k not in LABELS:
            raise Problem('Unsupported action. Nothing was run.')
        if k == 'timer' and type(value) is int:
            value = str(value)
        v = text(value, BOUNDS.get(k, 64), empty=k == 'status')
        if k in CATALOG and v not in CATALOG[k]:
            raise Problem('This PC command is outside the supported list. Nothing was run.')
        if k == 'status' and v:
            raise Problem('System status takes no parameters.')
        if k == 'timer' and (not re.fullmatch('[0-9]{1,5}', v) or not 5 <= int(v) <= 86400):
            raise Problem('Choose a timer between 5 seconds and 24 hours.')
        if k not in ('note', 'remember') and ('\n' in v or '\r' in v or '\t' in v):
            raise Problem('Use one line for this action.')
        if any(unicodedata.bidirectional(c) in ('LRE', 'RLE', 'LRO', 'RLO', 'PDF', 'LRI', 'RLI', 'FSI', 'PDI') for c in v):
            raise Problem('Remove invisible direction changes from the proposed action.')
        clean.append({'kind': k, 'value': v, 'label': LABELS[k]})
    return clean


def step(kind, value=''):
    return {'kind': kind, 'value': value}


def clean_query(q):
    q = re.sub(r'^(?:(?:hey|okay|ok|hi|हेलो|हे)\s+)?(?:jarvis|जार्विस|जारविस)[\s,!.:-]*', '', q, flags=re.I)
    q = re.sub(r'^(?:please|pls|zara|jara|mere liye|can you|could you|कृपया)\s+', '', q, flags=re.I)
    return q.strip().rstrip('?!।.').strip()


def one(q):
    q = clean_query(q)
    lower = q.lower()
    if lower in ('system status', 'system report', 'check system', 'pc status', 'check my pc',
                 'system check', 'check system status', 'system ka status', 'system status batao',
                 'laptop status', 'battery', 'ram usage', 'सिस्टम स्टेटस'):
        return step('status')
    media = MEDIA_ALIASES.get(lower, lower)
    if media in MEDIA:
        return step('media', media)
    target = re.fullmatch(r'(?:open|launch|start|visit|go to|kholo)\s+(.+?)(?:\s+please)?', lower)
    if not target:
        target = re.fullmatch(r'(.+?)\s+(?:open(?:\s+k(?:ar|r)[oa]?)?|khol(?:o|na| do| de| do please)|chalao|खोलो|खोल दो|ओपन करो)', lower)
    if target:
        name = target.group(1).strip()
        name = ALIASES.get(name, name)
        if name in APPS:
            return step('app', name)
        if name in SITES:
            return step('site', name)
    search = re.fullmatch(r'(?:search(?: google)?(?: for)?|google(?: search)?|search on google)\s+(.+)', q, re.I)
    video = re.fullmatch(r'(?:youtube search(?: for)?|search (?:on )?youtube(?: for)?|youtube pe search(?: karo)?)\s+(.+)', q, re.I)
    if video or search:
        return step('youtube' if video else 'search', (video or search).group(1).strip())
    hsearch = re.fullmatch(r'(google|youtube)\s+(?:par|pe)\s+(.+?)\s+(?:search karo|dhundo|dhundho)', q, re.I)
    if hsearch:
        return step('search' if hsearch[1].lower() == 'google' else 'youtube', hsearch[2])
    timer = re.fullmatch(
        r'(?:(?:set|start|lagao)\s+)?(?:a\s+)?(?:(?:timer|टाइमर)(?:\s+for)?\s+)?'
        r'(\d{1,6})\s*[- ]?\s*(s|sec(?:ond)?s?|सेकंड|m|min(?:ute)?s?|मिनट|h|hr?s?|hours?|घंटे?)'
        r'(?:\s+(?:ka |के लिए |का )?(?:timer|टाइमर)(?:\s+(?:laga do|lagao|start karo|लगाओ|लगा दो))?)?', lower)
    if timer and ('timer' in lower or 'टाइमर' in lower):
        unit = timer[2]
        factor = 60 if unit.startswith(('m', 'म')) else 3600 if unit.startswith(('h', 'घ')) else 1
        return step('timer', str(int(timer[1]) * factor))
    for k, pattern in (
        ('remember', r'(?:remember(?: that)?|yaad rakh(?:o|na)?(?: ki)?|याद रखो(?: कि)?|याद रखना(?: कि)?)'),
        ('note', r'(?:note|save note|(?:make|create|write|take|save) a note(?: that)?|note likho|नोट लिखो)'),
        ('todo', r'(?:to-?do|add (?:a )?task|task|task add karo)')):
        m = re.fullmatch(pattern + r'(?:\s*:\s*|\s+)(.+)', q, re.I | re.S)
        if m:
            return step(k, m.group(1))
    return None


def local_plan(raw):
    q = clean_query(raw)
    if q.lower() in ('start focus mode', 'focus mode', 'study mode', 'focus mode chalu karo'):
        return [step('app', 'notepad'), step('timer', '1500')]
    # Free text following note / remember / search must stay literal.
    direct = one(q)
    if direct and direct['kind'] in ('remember', 'todo', 'note', 'search', 'youtube'):
        original = raw.strip()
        if original.endswith(('.', '!', '?', '।')):
            direct['value'] += original[len(original.rstrip('.!?।')):]
        return [direct]
    if direct:
        return [direct]
    parts = re.split(r'\s*(?:;|\n|\s+(?:and then|and|then|aur|or phir|or|fir|phir|और|फिर)\s+)\s*', q, flags=re.I)
    if len(parts) < 2:
        return []
    result = []
    for i, p in enumerate(parts):
        item = one(p)
        if not item:
            name = ALIASES.get(p.lower(), p.lower())
            if (i and result[-1]['kind'] in ('app', 'site')) or re.search(r'\s(?:kholo|khol do|खोलो)$', q, re.I):
                if name in APPS or name in SITES:
                    item = step('app' if name in APPS else 'site', name)
        if not item:
            return []
        result.append(item)
    return result


def math_answer(q):
    expr = re.sub(r'^(?:calculate|what is|solve|compute|kitna hai)\s+', '', q.lower())
    expr = expr.replace('×', '*').replace('÷', '/').replace('^', '**').rstrip('= ')
    if not re.fullmatch(r'[\d\s()+\-*/%.]{1,110}', expr) or not re.search(r'\d', expr) or not re.search(r'[+\-*/%]', expr):
        return None
    operations = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
                  ast.Div: operator.truediv, ast.Mod: operator.mod, ast.Pow: operator.pow}

    def compute(node):
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            v = node.value
        elif isinstance(node, ast.BinOp) and type(node.op) in operations:
            a, b = compute(node.left), compute(node.right)
            if isinstance(node.op, ast.Pow) and (abs(b) > 12 or int(b) != b):
                raise ValueError
            v = operations[type(node.op)](a, b)
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            v = (-1 if isinstance(node.op, ast.USub) else 1) * compute(node.operand)
        else:
            raise ValueError
        if not math.isfinite(v) or abs(v) > 1e18:
            raise ValueError
        return v
    try:
        value = compute(ast.parse(expr, mode='eval').body)
    except (ValueError, ArithmeticError, SyntaxError):
        raise Problem('Use basic arithmetic. Check for division by zero or very large numbers.') from None
    return f'{expr} = ' + (f'{value:.12g}' if isinstance(value, float) else str(value))


def local_answer(raw, app):
    q = clean_query(raw).lower()
    if q in ('', 'hi', 'hello', 'hey', 'namaste', 'हेलो', 'नमस्ते'):
        return 'Namaste! Main ready hoon. Try “System status” or say “GitHub kholo”.'
    if q in ('help', 'commands', 'what can you do', 'show commands', 'kya kar sakte ho'):
        return HELP
    if q in ('time', 'time kya hai', 'time batao', 'kitne baje hain', 'kitne baje hai', 'what time is it',
             'what is the time', 'date', 'today', 'today’s date', "today's date", 'टाइम बताओ', 'समय बताओ'):
        return datetime.now().strftime('%I:%M %p · %A, %d %B %Y').lstrip('0')
    if q in ('show memory', 'show my memories', 'recall', 'memory', 'what do you remember',
             'what do you remember about me', 'kya yaad hai', 'meri memory dikhao'):
        return app.recall('memory')
    if q in ('my tasks', 'show tasks', 'todo list', 'show my tasks', 'tasks dikhao'):
        return app.recall('todo')
    if q in ('my notes', 'show notes', 'notes dikhao'):
        return app.recall('note')
    if q in ('my name', 'what is my name', 'mera naam kya hai', 'who am i'):
        return 'Your profile name is ' + app.prefs()['name'] + '.'
    return math_answer(q)
