"""Local state, provider selection and one-use task approvals."""
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time

import commands
import desktop
from desktop import Problem
import providers as ai
from level4 import Level4

DEFAULTS = dict(name='Satyam', active='Local', language='en-IN', speech='Browser',
                speak=True, share=False, motion=True, voice='', rate=1.0,
                voiceEnglish='', voiceHindi='', voiceTone='natural', onlineVoice=False, replyStyle='auto')
OPTIONS = dict(active=('Local', *ai.PROVIDERS), language=('en-IN', 'hi-IN', 'en-US', 'en-GB'),
               speech=('Browser', *ai.AUDIO), voiceTone=('natural','friendly','calm','professional'),
               replyStyle=('auto','hinglish','hindi','indian-english'))
KINDS = ('memory', 'todo', 'note', 'timer')
LIFETIME = 180


class Assistant:
    def __init__(self, directory):
        self.path = Path(directory)
        self.path.mkdir(parents=True, exist_ok=True)
        self.notes = self.path / 'Notes'
        self.notes.mkdir(exist_ok=True)
        self.db = self.path / 'jarvis.sqlite3'
        self.lock = threading.RLock()
        self.keys = {}
        self.jobs = {}
        self.chat_epoch = 0
        self.context_after = 0
        self.stats = desktop.Stats(self.path)
        with self.connection() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY,v TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS providers(name TEXT PRIMARY KEY,model TEXT NOT NULL,secret TEXT);
            CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,
              body TEXT NOT NULL,ts INTEGER NOT NULL,due INTEGER,done INTEGER DEFAULT 0,file TEXT);
            CREATE TABLE IF NOT EXISTS routines(id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT UNIQUE NOT NULL, steps TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS session(key TEXT PRIMARY KEY,boundary INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,ts INTEGER NOT NULL,
              source TEXT NOT NULL,question TEXT NOT NULL,answer TEXT NOT NULL);
            """)
            row = db.execute("SELECT boundary FROM session WHERE key='context'").fetchone()
            self.context_after = row[0] if row else 0
        self.level4 = Level4(self)

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.db, timeout=8)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def prefs(self):
        with self.connection() as db:
            prefs = {**DEFAULTS, **{row['k']: json.loads(row['v']) for row in db.execute('SELECT * FROM config')}}
        flags = self.providers()
        if prefs['active'] != 'Local' and not flags.get(prefs['active'], {}).get('ready'):
            prefs['active'] = 'Local'
        if prefs['speech'] != 'Browser' and not flags.get(prefs['speech'], {}).get('ready'):
            prefs['speech'] = 'Browser'
        return prefs

    def settings(self, values):
        if not isinstance(values, dict) or not values or not set(values) <= DEFAULTS.keys():
            raise Problem('Unknown settings.')
        clean = {}
        for name, v in values.items():
            if name in OPTIONS:
                if v not in OPTIONS[name]:
                    raise Problem('Invalid option.')
                if name in ('active', 'speech') and v in ai.PROVIDERS and not self.providers()[v]['ready']:
                    raise Problem('Connect that provider first.')
            elif name == 'rate':
                if type(v) not in (int, float) or not .65 <= v <= 1.45:
                    raise Problem('Select a speed between 0.65 and 1.45.')
            elif name in ('name', 'voice', 'voiceEnglish', 'voiceHindi'):
                v = commands.text(v, 32 if name == 'name' else 300, empty=name != 'name')
            elif type(v) is not bool:
                raise Problem('Invalid switch.')
            clean[name] = v
        with self.connection() as db:
            db.executemany('INSERT OR REPLACE INTO config VALUES (?,?)', [(k, json.dumps(v)) for k, v in clean.items()])
        return self.state()

    def providers(self):
        with self.connection() as db:
            saved = {row['name']: row for row in db.execute('SELECT * FROM providers')}
        result = {}
        for name, (_, default, url) in ai.PROVIDERS.items():
            row = saved.get(name)
            stored = bool(row and row['secret'])
            result[name] = dict(ready=stored or name in self.keys, saved=stored,
                                model=row['model'] if row else default, default=default, url=url,
                                vision=name in ai.VISION, audio=name in ai.AUDIO)
        return result

    def configure(self, p):
        name = p.get('name')
        if name not in ai.PROVIDERS:
            raise Problem('Choose a supported provider.')
        with self.lock:
            if p.get('forget') is True:
                self.keys.pop(name, None)
                with self.connection() as db:
                    db.execute('DELETE FROM providers WHERE name=?', (name,))
                    for k, fallback in (('active', 'Local'), ('speech', 'Browser')):
                        db.execute('UPDATE config SET v=? WHERE k=? AND v=?', (json.dumps(fallback), k, json.dumps(name)))
                return self.state()
            model = commands.text(p.get('model'), 128)
            if not re.fullmatch(r'[a-zA-Z0-9._:/-]+', model):
                raise Problem('Check your model ID.')
            key = commands.text(p.get('key', ''), 512, empty=True)
            if not key:
                key = self.credentials(name)[2]
            if not re.fullmatch(r'[!-~]{8,512}', key):
                raise Problem('Paste the full API key with no spaces.')
            stored = desktop.protect(key) if p.get('save') is True else None
            with self.connection() as db:
                db.execute('INSERT OR REPLACE INTO providers VALUES (?,?,?)', (name, model, stored))
            if stored:
                self.keys.pop(name, None)
            else:
                self.keys[name] = key
            return self.settings({'active': name})

    def credentials(self, name):
        if name not in ai.PROVIDERS:
            raise Problem('Choose a cloud provider first.')
        with self.lock:
            with self.connection() as db:
                row = db.execute('SELECT * FROM providers WHERE name=?', (name,)).fetchone()
            if row:
                key = desktop.protect(row['secret'], True) if row['secret'] else self.keys.get(name)
                if key:
                    return name, row['model'], key
        raise Problem('Connect ' + name + ' in Settings to use this feature.')

    def state(self):
        with self.connection() as db:
            records = [dict(x) for x in db.execute('SELECT * FROM records ORDER BY id DESC')]
            routines = [dict(id=x['id'], name=x['name'], count=len(json.loads(x['steps'])))
                        for x in db.execute('SELECT * FROM routines ORDER BY id DESC')]
            history = [dict(x) for x in db.execute('SELECT * FROM activity ORDER BY id DESC LIMIT 50')]
        return dict(prefs=self.prefs(), providers=self.providers(), records=records, history=history, routines=routines,
                    windows=desktop.WINDOWS, directory=str(self.notes))

    def recall(self, kind):
        with self.connection() as db:
            rows = db.execute('SELECT body FROM records WHERE kind=? AND done=0 ORDER BY id DESC LIMIT 20',
                              (kind,)).fetchall()
        return '\n'.join('• ' + commands.shorten(r['body'], 400) for r in rows) or 'No saved entries yet.'

    def add(self, kind, value):
        if kind not in KINDS:
            raise Problem('Select a supported item.')
        s = commands.validate([commands.step('remember' if kind == 'memory' else kind, value)])[0]
        body = s['value']
        now = int(time.time())
        due = now + int(body) if kind == 'timer' else None
        filename = None
        with self.lock, self.connection() as db:
            if db.execute('SELECT count(*) FROM records').fetchone()[0] >= 1000:
                raise Problem('Remove some old items before saving more.')
            if kind == 'note':
                filename = datetime.now().strftime('Note-%Y%m%d-%H%M%S-') + secrets.token_hex(3) + '.txt'
                with (self.notes / filename).open('x', encoding='utf-8') as out:
                    out.write(body + '\n')
            db.execute('INSERT INTO records(kind,body,ts,due,file) VALUES(?,?,?,?,?)',
                       (kind, body, now, due, filename))
        return {'note': 'Created ' + str(filename), 'memory': 'Saved to local memory.',
                'todo': 'Added to your tasks.', 'timer': 'Timer started.'}[kind]

    def record(self, p):
        op = p.get('op')
        if op == 'add':
            self.add(p.get('kind'), p.get('value'))
        elif op == 'folder':
            if not desktop.WINDOWS:
                raise Problem('Open the folder manually on this platform.')
            os.startfile(str(self.notes))
        elif op in ('remove', 'toggle') and type(p.get('id')) is int:
            with self.connection() as db:
                if op == 'remove':
                    # Removing a note from the index never deletes a file.
                    db.execute('DELETE FROM records WHERE id=?', (p['id'],))
                else:
                    db.execute("UPDATE records SET done=1-done WHERE kind='todo' AND id=?", (p['id'],))
        else:
            raise Problem('Unsupported library operation.')
        return self.state()

    def log(self, who, query, answer):
        with self.connection() as db:
            db.execute('INSERT INTO activity(ts,source,question,answer) VALUES(?,?,?,?)',
                       (int(time.time()), who, query, answer))
            db.execute('DELETE FROM activity WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT 50)')

    def clear(self):
        with self.lock, self.connection() as db:
            self.chat_epoch += 1
            self.context_after = 0
            db.execute('DELETE FROM activity')
            db.execute('DELETE FROM session')
        return self.state()

    def context(self, source, share):
        with self.connection() as db:
            rows = db.execute('SELECT question,answer FROM activity WHERE source=? AND id>? ORDER BY id DESC LIMIT 4',
                              (source, self.context_after)).fetchall()
            memories = ([x[0] for x in db.execute("SELECT body FROM records WHERE kind='memory' ORDER BY id DESC LIMIT 15")]
                        if share else [])
        history = []
        for row in reversed(rows):
            for role, field in (('user', 'question'), ('assistant', 'answer')):
                history.append({'role': role, 'content': commands.shorten(row[field], 1800)})
        return history, memories

    def routine(self, p):
        with self.lock, self.connection() as db:
            if p.get('op') == 'remove' and type(p.get('id')) is int:
                db.execute('DELETE FROM routines WHERE id=?', (p['id'],))
            elif p.get('op') == 'save':
                name = commands.text(p.get('name'), 36).casefold()
                if not re.fullmatch(r'[a-z0-9][a-z0-9 -]*', name):
                    raise Problem('Use English letters, numbers, spaces and hyphens for a routine name.')
                if db.execute('SELECT COUNT(*) FROM routines').fetchone()[0] >= 24:
                    raise Problem('Remove a routine before adding another.')
                job = self.jobs.get(p.get('job'))
                if not job or job['state'] != 'done':
                    raise Problem('You can save a recently completed plan.')
                steps = [commands.step(s['kind'], s['value']) for s in job['steps']]
                commands.validate(steps)
                try:
                    db.execute('INSERT INTO routines(name,steps) VALUES(?,?)', (name, json.dumps(steps)))
                except sqlite3.IntegrityError:
                    raise Problem('This name is already in use.') from None
            else:
                raise Problem('Unknown routine operation.')
        return self.state()

    def compare(self, p):
        # A separate, explicitly addressed request with no memory, tools or history.
        q = commands.text(p.get('query'), 6000)
        names = p.get('providers')
        if (not isinstance(names, list) or len(names) != 2 or
                any(n not in ai.PROVIDERS for n in names) or names[0] == names[1]):
            raise Problem('Choose two different providers.')
        configs = [self.credentials(n) for n in names]
        epoch = self.chat_epoch

        def answer(cfg):
            messages = [{'role':'system','content':'Answer directly in the language used by the user. You have no tools or computer access.'},
                        {'role':'user','content':q}]
            try:
                return {'source':cfg[0], 'reply':ai.completion(cfg, messages)[:16000], 'ok':True}
            except Problem as exc:
                return {'source':cfg[0], 'reply':str(exc), 'ok':False}

        with ThreadPoolExecutor(max_workers=2) as pool:
            answers = list(pool.map(answer, configs))
        with self.lock:
            if epoch == self.chat_epoch:
                self.log('Compare', q, '\n\n'.join(r['source']+'\n'+r['reply'] for r in answers))
        return {'answers':answers}

    def ask(self, p):
        q = commands.text(p.get('query'), 6000)
        photo = p.get('image', '')
        doc = commands.text(p.get('document', ''), 32000, empty=True)
        prefs = self.prefs()
        if p.get('source', prefs['active']) != prefs['active']:
            raise Problem('The active provider changed. Refresh and send again.')
        epoch = self.chat_epoch
        source = 'Local'
        reply, steps = None, []
        if not photo and not doc:
            match = re.fullmatch(r'(?:run routine|routine chalao) (.+)', commands.clean_query(q).casefold())
            if match:
                with self.connection() as db:
                    record = db.execute('SELECT steps FROM routines WHERE name=?', (match[1],)).fetchone()
                if not record:
                    reply = 'Routine not found. Open Tasks to see saved routines.'
                else:
                    steps = json.loads(record['steps'])
            else:
                reply = commands.local_answer(q, self)
            if not reply and not steps:
                steps = commands.local_plan(q)
            if steps == [commands.step('status')]:
                reply, steps = self.stats.report(), []
            if steps:
                reply = 'Review this plan. I’ll run the steps in order after you approve.'
        if not reply:
            if prefs['active'] == 'Local':
                if photo or doc:
                    raise Problem('Connect a compatible AI provider to analyse attachments.')
                reply = 'I can run local commands. Try “help” or connect an AI provider in Settings for this request.'
            else:
                source = prefs['active']
                history, memories = self.context(source, prefs['share'])
                reply, steps = ai.ask(self.credentials(source), q, history, memories, photo, doc, reply_style=prefs['replyStyle'])
        try:
            checked = commands.validate(steps)
        except Problem as error:
            if source == 'Local':
                raise
            reply = 'I rejected an unsupported plan. No actions ran. ' + str(error)
            checked = []
        reply = reply.strip() or ('Review these steps.' if checked else 'Please rephrase your request.')
        with self.lock:
            if epoch != self.chat_epoch:
                raise Problem('This request was stopped when you cleared your activity.')
            label = ('[Photo] ' if photo else '[Text file] ' if doc else '') + q
            self.log(source, label, reply)
            job = self.propose(checked) if checked else None
        return dict(reply=reply, source=source, job=job)

    @staticmethod
    def snapshot(job):
        return {k: v for k, v in job.items() if k != 'created'} | {'steps': [s.copy() for s in job['steps']]}

    def propose(self, checked):
        with self.lock:
            now = time.monotonic()
            self.jobs = {k: v for k, v in self.jobs.items()
                         if now - v['created'] < 2 * LIFETIME or v['state'] == 'running'}
            if len(self.jobs) >= 40:
                raise Problem('Too many plans. Allow a few minutes for old plans to expire.')
            token = secrets.token_urlsafe(18)
            job = {'id': token, 'state': 'pending', 'created': now,
                   'steps': [dict(s, status='waiting', result='') for s in checked]}
            self.jobs[token] = job
            return self.snapshot(job)

    def job(self, p):
        with self.lock:
            token, op = p.get('id'), p.get('op')
            job = self.jobs.get(token)
            if not job:
                raise Problem('This plan no longer exists. Ask again.')
            if job['state'] == 'pending' and time.monotonic() - job['created'] >= LIFETIME:
                job['state'] = 'expired'
            if op == 'approve':
                if job['state'] != 'pending':
                    raise Problem('This plan has expired or has already been handled.')
                if any(j['state'] == 'running' for j in self.jobs.values()):
                    raise Problem('Wait for the current plan to finish.')
                job['state'] = 'running'
                threading.Thread(target=self.run, args=(job,), daemon=True).start()
            elif op == 'cancel' and job['state'] in ('pending', 'running'):
                job['state'] = 'cancelled'
                for s in job['steps']:
                    if s['status'] == 'waiting':
                        s['status'] = 'skipped'
            elif op not in ('poll', 'cancel'):
                raise Problem('Unknown plan operation.')
            return self.snapshot(job)

    def execute(self, item):
        k, v = item['kind'], item['value']
        if k == 'app':
            return desktop.launch(v)
        if k in ('site', 'search', 'youtube'):
            return desktop.browse(k, v)
        if k == 'media':
            return desktop.media(v)
        if k == 'status':
            return self.stats.report()
        return self.add('memory' if k == 'remember' else k, v)

    def run(self, job):
        epoch = self.chat_epoch
        for i, item in enumerate(job['steps']):
            if i:
                time.sleep(.75)
            with self.lock:
                if job['state'] != 'running':
                    break
                item['status'] = 'running'
            try:
                result = self.execute(item)
                status = 'done'
            except Exception as exc:
                status = 'failed'
                result = str(exc) if isinstance(exc, Problem) else 'Could not complete this step. Check app availability and file permissions.'
            with self.lock:
                item.update(status=status, result=result)
                if status == 'failed':
                    job['state'] = 'failed'
                    for s in job['steps'][i + 1:]:
                        s['status'] = 'skipped'
                    break
        with self.lock:
            if job['state'] == 'running':
                job['state'] = 'done'
            if epoch == self.chat_epoch:
                self.log('Action', 'Plan ' + job['state'], '\n'.join(
                    s['label'] + ' · ' + (s['result'] or s['status']) for s in job['steps']))

    def api(self, action, params):
        if action in ('knowledge', 'workflow'):
            return self.level4.api(action, params)
        if action == 'state':
            return self.state()
        if action == 'stats':
            return self.stats.read()
        if action == 'settings':
            return self.settings(params)
        if action == 'provider':
            return self.configure(params)
        if action == 'test':
            ai.completion(self.credentials(params.get('name')), [{'role': 'user', 'content': 'Reply with OK.'}], 768)
            return {'ok': True}
        if action == 'transcribe':
            selected = self.prefs()['speech']
            if params.get('source') != selected:
                raise Problem('The speech engine changed. Record a new clip.')
            return {'text': ai.transcribe(self.credentials(selected), params.get('audio'))}
        if action == 'compare':
            return self.compare(params)
        if action == 'routine':
            return self.routine(params)
        if action == 'ask':
            return self.ask(params)
        if action == 'job':
            return self.job(params)
        if action == 'record':
            return self.record(params)
        if action == 'new':
            with self.lock, self.connection() as db:
                self.context_after = db.execute('SELECT COALESCE(MAX(id),0) FROM activity').fetchone()[0]
                db.execute("INSERT OR REPLACE INTO session VALUES ('context',?)", (self.context_after,))
            return {'ok': True}
        if action == 'clear':
            return self.clear()
        raise Problem('Unknown request.')
