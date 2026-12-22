import json
from unittest.mock import patch
import tempfile
import unittest
import time
from html.parser import HTMLParser

from core import Assistant
from desktop import Problem
import main


class Features(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.a = Assistant(self.folder)

    def test_routine_reusable_with_new_approval(self):
        job = self.a.ask({'query':'Todo: Study for 20 minutes'})['job']
        params = {'op':'save','job':job['id'],'name':'Study time'}
        with self.assertRaises(Problem):
            self.a.routine(params)
        self.a.job({'op':'approve','id':job['id']})
        for _ in range(160):
            if self.a.job({'op':'poll','id':job['id']})['state']=='done':
                break
            time.sleep(.02)
        saved = self.a.api('routine',params)['routines'][0]
        self.assertEqual(saved['name'],'study time')
        with self.assertRaises(Problem):
            self.a.routine(params)
        new = Assistant(self.folder)
        second = new.ask({'query':'Hey Jarvis, run routine Study time.'})['job']
        self.assertEqual(second['state'],'pending')
        self.assertEqual(second['steps'][0]['value'],job['steps'][0]['value'])
        self.assertNotEqual(job['id'],second['id'])
        self.assertEqual(len(new.state()['records']),1)
        self.assertEqual(new.routine({'op':'remove','id':saved['id']})['routines'],[])
        self.assertIsNone(new.ask({'query':'Run routine study time'})['job'])

    def test_new_chat_boundary_persists(self):
        self.a.log('Gemini','earlier test prompt','earlier response')
        self.a.api('new',{})
        self.assertFalse(Assistant(self.folder).context('Gemini',True)[0])
        self.assertEqual(len(self.a.state()['history']),1)
        self.a.clear()
        self.a.log('Gemini','after reset','new response')
        self.assertEqual(len(Assistant(self.folder).context('Gemini',False)[0]),2)

    @patch('providers.completion')
    def test_compare_has_no_tools_and_no_history(self,complete):
        for n in ['Gemini','OpenAI']:
            self.a.configure({'name':n,'model':'test','key':'fake-test-key'})
        self.a.add('memory','must remain local')
        self.a.settings({'share':True})
        self.a.log('Gemini','earlier prompt','must remain local')
        def fake(cfg,messages):
            self.assertNotIn('must remain local',json.dumps(messages))
            if cfg[0]=='OpenAI':
                raise Problem('unavailable')
            return '{"reply":"Try this","steps":[{"kind":"app","value":"notepad"}]}'
        complete.side_effect=fake
        result = self.a.api('compare',{'providers':['Gemini','OpenAI'],'query':'How do clouds form?'})
        self.assertEqual(len(result['answers']),2)
        self.assertTrue(result['answers'][0]['ok'])
        self.assertFalse(result['answers'][1]['ok'])
        self.assertEqual(complete.call_count,2)
        self.assertFalse(self.a.jobs)
        self.assertEqual(self.a.state()['history'][0]['source'],'Compare')

    def test_compare_checks_configuration(self):
        for providers in [['Groq'],['Groq','Groq'],['OpenAI','DeepSeek'],['OpenAI','not a provider']]:
            with self.assertRaises(Problem):
                self.a.compare({'providers':providers,'query':'test'})

    def test_asset_wiring(self):
        class Tags(HTMLParser):
            def handle_starttag(self, tag, attrs):
                attrs = dict(attrs)
                if 'id' in attrs:
                    ids.append(attrs['id'])
                if tag in ('script','img','link'):
                    files.append(attrs.get('href') or attrs.get('src'))
        ids,files = [],[]
        Tags().feed((main.WEB/'index.html').read_text(encoding='utf-8'))
        self.assertEqual(len(set(ids)), len(ids))
        for x in files:
            self.assertIn(x,main.ASSETS)
        self.assertIn('orb',ids)
        self.assertIn('query',ids)
        self.assertIn('send',ids)
