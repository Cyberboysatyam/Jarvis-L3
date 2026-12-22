"""Run in temporary directories only. No desktop actions or external network."""
import base64
import concurrent.futures
from contextlib import closing
import http.client
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import commands
import core
import desktop
import main
import providers

FAKE_KEY = 'unit-test-only-value'


class TestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.a = core.Assistant(self.tmp.name)

    def ask(self, q, **kwargs):
        return self.a.api('ask', dict(query=q, **kwargs))

    def configure(self, n='Gemini'):
        return self.a.api('provider', {'name': n, 'model': providers.PROVIDERS[n][1], 'key': FAKE_KEY})

    def operate(self, plan, op):
        return self.a.api('job', dict(id=plan['id'], op=op))

    def finish(self, plan):
        until = time.monotonic() + 5
        while time.monotonic() < until:
            j = self.operate(plan, 'poll')
            if j['state'] != 'running':
                return j
            time.sleep(.025)
        self.fail('plan did not complete')


class Grammar(unittest.TestCase):
    def check(self, q, pairs):
        self.assertEqual(commands.local_plan(q), [dict(kind=k, value=v) for k, v in pairs])

    def test_hinglish_compound(self):
        self.check('Jarvis, GitHub kholo aur 25 minute ka timer lagao.',
                   [('site','github'),('timer','1500')])
        self.check('Notepad kholo aur Calculator kholo', [('app','notepad'),('app','calculator')])
        self.check('notepad aur github kholo', [('app','notepad'),('site','github')])

    def test_english_hindi(self):
        self.check('Open Notepad and Calculator', [('app','notepad'),('app','calculator')])
        self.check('हे जार्विस, गूगल खोलो और 5 मिनट का टाइमर लगाओ।', [('site','google'),('timer','300')])
        self.check('Start focus mode',[('app','notepad'),('timer','1500')])

    def test_free_text(self):
        self.check('Note: Coffee and tea.', [('note','Coffee and tea.')])
        self.check('Todo: Study for exams', [('todo','Study for exams')])
        self.check('Yaad rakho ki mujhe coding pasand hai', [('remember','mujhe coding pasand hai')])
        self.check('Search for salt and pepper', [('search','salt and pepper')])
        self.check('YouTube search Python tips', [('youtube','Python tips')])
        self.check('volume kam karo',[('media','volume down')])

    def test_unknown(self):
        self.check('open something unknown',[])
        self.check('Open GitHub and do something unknown',[])
        self.check('What is a note?',[])

    def test_math(self):
        self.assertEqual(commands.math_answer('Calculate 1250 * 3 + 250'), '1250 * 3 + 250 = 4000')
        self.assertEqual(commands.math_answer('1/2'), '1/2 = 0.5')
        self.assertIsNone(commands.math_answer('arbitrary()'))
        for expr in ('1/0','10^99','3**(2**12)'):
            with self.assertRaises(desktop.Problem):
                commands.math_answer(expr)

    def test_schema(self):
        for value in ([{'kind':'app','value':'arbitrary program'}],
                      [{'kind':'site','value':'invalid'}], [{'kind':'other','value':''}],
                      [{'kind':'media','value':'missing'}], [{'kind':'timer','value':'1'}],
                      [{'kind':'timer','value':'86401'}], [{'kind':'timer','value':'22.2'}],
                      [{'kind':'note','value':'text','extra':True}],
                      [{'kind':{},'value':'text'}], [{'kind':'note','value':'x\u202ey'}],
                      [{'kind':'status','value':'a'}], [{'kind':'todo','value':'a'*241}],
                      None, {}, [commands.step('status')]*9):
            with self.subTest(value=value),self.assertRaises(desktop.Problem):
                commands.validate(value)


class Local(TestCase):
    def test_default(self):
        self.assertEqual(self.a.state()['prefs']['active'],'Local')
        self.assertFalse(self.a.state()['prefs']['share'])
        self.assertEqual(self.a.state()['records'],[])
        if os.name == 'nt' or Path('/proc/stat').exists():
            self.assertIn('RAM',self.ask('System status')['reply'])
        self.assertIn('Local',self.ask('hello')['source'])
        self.assertIsNone(self.ask('how is everything?')['job'])
        self.assertIn('GitHub',self.ask('help')['reply'])

    def test_approval_once(self):
        plan = self.ask('Yaad rakho ki mujhe Hinglish pasand hai')['job']
        self.assertEqual(self.a.state()['records'],[])
        plan['steps'][0]['value']='edited client copy'
        self.operate(plan,'approve')
        self.assertEqual(self.finish(plan)['state'],'done')
        with self.assertRaises(desktop.Problem):
            self.operate(plan,'approve')
        self.assertIn('Hinglish',self.ask('show my memories')['reply'])
        new=core.Assistant(self.tmp.name)
        self.assertEqual(len(new.state()['records']),1)
        self.assertIn('Hinglish',new.recall('memory'))

    def test_cancel(self):
        plan = self.ask('Note: This must never run')['job']
        self.assertEqual(self.operate(plan,'cancel')['state'],'cancelled')
        with self.assertRaises(desktop.Problem):
            self.operate(plan,'approve')
        self.assertEqual(list(self.a.notes.iterdir()),[])

    def test_expiration(self):
        plan=self.ask('start a 25 minute timer')['job']
        self.a.jobs[plan['id']]['created']-=core.LIFETIME+1
        with self.assertRaises(desktop.Problem):
            self.operate(plan,'approve')
        self.assertEqual(self.operate(plan,'poll')['state'],'expired')

    def test_race(self):
        plan=self.ask('todo: review code')['job']
        def worker(_):
            try:
                self.operate(plan,'approve')
                return 1
            except desktop.Problem:
                return 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(worker,range(4))),1)
        self.assertEqual(self.finish(plan)['state'],'done')
        self.assertEqual(len(self.a.state()['records']),1)

    @patch('desktop.launch',return_value='Launch requested.')
    def test_chain(self,launch):
        before=int(time.time())
        plan=self.ask('Start focus mode')['job']
        launch.assert_not_called()
        self.operate(plan,'approve')
        done=self.finish(plan)
        launch.assert_called_once_with('notepad')
        self.assertEqual([s['status'] for s in done['steps']],['done','done'])
        self.assertGreaterEqual(self.a.state()['records'][0]['due'],before+1500)

    @patch('desktop.launch', side_effect=OSError)
    def test_fail_closed(self,launch):
        plan=self.ask('start focus mode')['job']
        self.operate(plan,'approve')
        done=self.finish(plan)
        self.assertEqual(done['state'],'failed')
        self.assertEqual(done['steps'][1]['status'],'skipped')
        self.assertEqual(self.a.state()['records'],[])

    def test_cancel_in_progress(self):
        called=threading.Event()
        with patch('desktop.launch',side_effect=lambda n:called.set() or 'Launched'):
            plan=self.ask('Start focus mode')['job']
            self.operate(plan,'approve')
            self.assertTrue(called.wait(1))
            done=self.operate(plan,'cancel')
            self.assertEqual(done['steps'][1]['status'],'skipped')
            time.sleep(.86)
            self.assertEqual(self.a.state()['records'],[])

    def test_notes_and_tasks(self):
        self.a.add('note','अपना नोट')
        self.a.add('note','Another note')
        files=list(self.a.notes.glob('*.txt'))
        self.assertEqual(len(files),2)
        self.assertIn('अपना नोट\n',[f.read_text(encoding='utf-8') for f in files])
        self.a.record({'op':'remove','id':self.a.state()['records'][0]['id']})
        self.assertTrue(all(f.exists() for f in files))
        self.a.record({'op':'add','kind':'todo','value':'Check code'})
        first=self.a.state()['records'][0]
        self.assertIn('Check code',self.ask('show tasks')['reply'])
        self.a.record({'op':'toggle','id':first['id']})
        self.assertNotIn('Check code',self.ask('show tasks')['reply'])

    def test_settings_and_history(self):
        self.a.settings({'name':'Test user','rate':1.2,'language':'hi-IN','motion':False})
        with self.assertRaises(desktop.Problem):
            self.a.settings({'active':'Gemini'})
        with self.assertRaises(desktop.Problem):
            self.a.settings({'rate':4})
        self.assertIn('Test user',core.Assistant(self.tmp.name).ask({'query':'my name'})['reply'])
        for n in range(55):
            self.a.log('Local',str(n),'ok')
        self.assertEqual(len(self.a.state()['history']),50)
        self.a.clear()
        self.assertFalse(self.a.state()['history'])

    @patch('desktop.open_url')
    def test_web_targets(self,op):
        desktop.browse('site','github')
        op.assert_called_with('https://github.com/')
        desktop.browse('search','foo & bar')
        op.assert_called_with('https://www.google.com/search?q=foo+%26+bar')
        desktop.browse('youtube','ice cream')
        op.assert_called_with('https://www.youtube.com/results?search_query=ice+cream')

    @unittest.skipUnless(desktop.WINDOWS,'Windows only')
    def test_windows_protection(self):
        protected=desktop.protect(FAKE_KEY)
        self.assertNotIn(FAKE_KEY,protected)
        self.assertEqual(desktop.protect(protected,True),FAKE_KEY)


def chat(answer):
    return {'choices':[{'message':{'content':answer}}]}


class Cloud(TestCase):
    def test_no_key_in_state_or_storage(self):
        result=self.configure()
        self.assertTrue(result['providers']['Gemini']['ready'])
        self.assertNotIn(FAKE_KEY,json.dumps(result))
        self.assertNotIn(FAKE_KEY.encode(),self.a.db.read_bytes())
        self.assertEqual(core.Assistant(self.tmp.name).prefs()['active'],'Local')
        self.a.configure({'name':'Gemini','forget':True})
        self.assertFalse(self.a.state()['providers']['Gemini']['ready'])

    @patch('providers.send',return_value=chat('{"reply":"Hello","steps":[]}'))
    def test_all_routes_and_destinations(self,send):
        for name,values in providers.PROVIDERS.items():
            self.configure(name)
            result=self.ask('Write a greeting for me')
            self.assertEqual(result['reply'],'Hello')
            self.assertEqual(result['source'],name)
            url,key,payload=send.call_args[0]
            self.assertEqual(url,values[0])
            self.assertEqual(key,FAKE_KEY)
            self.assertEqual(json.loads(payload)['model'],values[1])
        self.assertEqual(send.call_count,4)
        self.ask('Open Notepad')
        self.assertEqual(send.call_count,4)

    @patch('providers.send',return_value=chat('A regular answer'))
    def test_context_privacy(self,send):
        self.configure()
        self.a.add('memory','specific memory XYZ')
        self.ask('first question ABC')
        self.assertNotIn(b'XYZ',send.call_args[0][2])
        self.a.settings({'share':True})
        self.ask('next question')
        self.assertIn(b'ABC',send.call_args[0][2])
        self.assertIn(b'XYZ',send.call_args[0][2])
        self.a.api('new',{})
        self.ask('new conversation')
        self.assertNotIn(b'ABC',send.call_args[0][2])
        self.configure('Groq')
        self.ask('separate provider')
        self.assertNotIn(b'new conversation',send.call_args[0][2])

    @patch('providers.send',return_value=chat('{"reply":"Photo received","steps":[]}'))
    def test_images_and_files(self,send):
        frame=base64.b64encode(b'\xff\xd8\xff' + b'frame-data-test' + b'\xff\xd9').decode()
        for name in providers.VISION:
            self.configure(name)
            self.ask('Describe this',image=frame)
            payload=json.loads(send.call_args[0][2])
            self.assertEqual(payload['messages'][-1]['content'][1]['image_url']['url'],'data:image/jpeg;base64,'+frame)
        self.assertNotIn(frame,json.dumps(self.a.state()))
        self.ask('Summarize the attached text',document='SampleDocumentOnly')
        self.assertIn(b'SampleDocumentOnly',send.call_args[0][2])
        self.assertNotIn('SampleDocumentOnly',json.dumps(self.a.state()))
        self.configure('DeepSeek')
        with self.assertRaises(desktop.Problem):
            self.ask('Describe',image=frame)

    @patch('providers.send')
    def test_speech_formats(self,send):
        raw=b'RIFF'+b'\x00'*4+b'WAVE'+bytes(44)
        for name in providers.AUDIO:
            self.configure(name)
            self.a.settings({'speech':name})
            send.return_value={'text':'hey'} if name=='Groq' else chat('hey')
            out=self.a.api('transcribe',{'audio':base64.b64encode(raw).decode(),'source':name})
            self.assertEqual(out['text'],'hey')
            if name=='Groq':
                self.assertIn(raw,send.call_args[0][2])
                self.assertIn('multipart/form-data',send.call_args[0][3])
            else:
                self.assertIn(b'input_audio',send.call_args[0][2])

    @patch('providers.send')
    def test_model_plan(self,send):
        self.configure()
        send.return_value=chat(json.dumps({'reply':'Plan ready','steps':[commands.step('todo','First'),commands.step('note','Second')]}))
        plan=self.ask('Plan my day')['job']
        self.assertEqual(plan['state'],'pending')
        self.assertEqual(self.a.state()['records'],[])
        self.operate(plan,'approve')
        self.assertEqual(self.finish(plan)['state'],'done')
        self.assertEqual(len(self.a.state()['records']),2)

    @patch('providers.send')
    def test_invalid_output_has_no_effect(self,send):
        self.configure()
        for answer in ['plain text', '{"reply":', '{"reply":"x","steps":[{"kind":"app","value":"unknown"}]}',
                       '{"reply":"x","steps":[{"kind":"todo","value":"valid"},{"kind":"other","value":"unknown"}]}']:
            send.return_value=chat(answer)
            self.assertIsNone(self.ask('Plan this')['job'])
        self.assertEqual(self.a.state()['records'],[])


class Web(TestCase):
    def setUp(self):
        super().setUp()
        self.s=main.Server(self.a)
        self.addCleanup(self.s.server_close)
        self.addCleanup(self.s.shutdown)
        threading.Thread(target=self.s.serve_forever,kwargs={'poll_interval':.01},daemon=True).start()

    def request(self,method,path,body=None,**headers):
        with closing(http.client.HTTPConnection(self.s.addr,timeout=3)) as conn:
            conn.request(method,path,json.dumps(body) if body is not None else None,headers)
            r=conn.getresponse()
            return r.status,r.getheaders(),r.read()

    def test_html_assets(self):
        status,headers,data=self.request('GET','/')
        self.assertEqual(status,200)
        self.assertIn('Content-Security-Policy',dict(headers))
        self.assertNotIn(self.s.token.encode(),data)
        self.assertIn(b'Jarvis',data)
        for path in main.ASSETS:
            self.assertEqual(self.request('GET',path)[0],200,path)
        for path in ['/main.py','/jarvis.sqlite3','/web/../core.py','/api/state']:
            self.assertEqual(self.request('GET',path)[0],404)

    def test_loopback_auth(self):
        self.assertEqual(self.s.server_address[0],'127.0.0.1')
        headers={'Content-Type':'application/json','Origin':self.s.origin,'X-Jarvis':self.s.token}
        for bad in ({'Origin':'https://example.invalid'},{'X-Jarvis':''},{'Host':'example.invalid'},{'Content-Type':'text/plain'}):
            status,_,_=self.request('POST','/api/state',{},**(headers|bad))
            self.assertEqual(status,403)
        ok,_,b=self.request('POST','/api/ask',{'query':'2+2'},**headers)
        self.assertEqual(ok,200)
        self.assertEqual(json.loads(b)['reply'],'2+2 = 4')

    def test_http_lifecycle(self):
        headers={'Content-Type':'application/json','Origin':self.s.origin,'X-Jarvis':self.s.token}
        for route,params in [('state',{'page':'p'}),('leave',{'page':'p'}),('state',{'page':'q'}),('leave',{'page':'p'})]:
            self.assertEqual(self.request('POST','/api/'+route,params,**headers)[0],200)
        self.assertIsNone(self.s.close_after)
        self.assertEqual(self.request('POST','/api/settings',{'name':''},**headers)[0],400)
        self.assertEqual(self.request('POST','/api/unknown',{},**headers)[0],400)


if __name__=='__main__':
    unittest.main()
