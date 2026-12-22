import base64
import io
import json
import tempfile
import threading
import time
import unittest
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from unittest.mock import patch
import portable
from core import Assistant
from desktop import Problem
from main import Server

def b64(x): return base64.b64encode(x).decode()
def example(steps=None): return {"version":1,"name":"Study","steps":steps or [{"kind":"todo","value":"Study chapter one"},{"kind":"timer","value":"60"}]}

class Level4Test(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.a=Assistant(self.temp.name)
    def knowledge(self,op,**kwargs): return self.a.api("knowledge",dict(op=op,**kwargs))
    def flow(self,op,**kwargs): return self.a.api("workflow",dict(op=op,**kwargs))
    def test_indian_voice_profiles_persist(self):
        saved=self.a.settings({"language":"hi-IN","voiceEnglish":"English India","voiceHindi":"Hindi India","voiceTone":"friendly","onlineVoice":False,"replyStyle":"hinglish"})
        self.assertEqual(saved["prefs"]["language"],"hi-IN")
        self.assertEqual(saved["prefs"]["voiceHindi"],"Hindi India")
        self.assertEqual(Assistant(self.temp.name).prefs()["voiceTone"],"friendly")
        self.assertFalse(Assistant(self.temp.name).prefs()["onlineVoice"])
        with self.assertRaises(Problem): self.a.settings({"voiceTone":"made-up"})
        with self.assertRaises(Problem): self.a.settings({"onlineVoice":"true"})
        with self.assertRaises(Problem): self.a.settings({"replyStyle":"unapproved"})
    @patch("providers.completion")
    def test_reply_language_preference_preserves_approval(self,complete):
        self.a.configure({"name":"Gemini","model":"demo","key":"fake-test-key"})
        self.a.settings({"replyStyle":"hinglish"})
        complete.return_value=json.dumps({"reply":"Theek hai","steps":[{"kind":"todo","value":"Read notes"}]})
        result=self.a.ask({"query":"Please organize a reading plan","source":"Gemini"})
        self.assertIn("Roman-script Hindi",complete.call_args.args[1][0]["content"])
        self.assertEqual(result["job"]["state"],"pending")
        self.assertFalse(self.a.state()["records"])
    def test_search_citations_persist_and_delete(self):
        self.knowledge("import",name="study.txt",content=b64(b"Intro\nPython lists preserve order.\nOther notes."))
        x=self.knowledge("search",query="What is Python list?")["results"]
        self.assertEqual(x[0]["name"],"study.txt")
        self.assertEqual(x[0]["line"],2)
        self.assertEqual(x[0]["text"],"Python lists preserve order.")
        self.assertEqual(len(self.a.state()["history"]),0)
        self.assertEqual(Assistant(self.temp.name).api("knowledge",{"op":"search","query":"lists"})["results"][0]["line"],2)
        self.knowledge("remove",id=x[0]["doc"])
        self.assertEqual(self.knowledge("search",query="lists")["results"],[])
    def test_unmatched_and_unicode(self):
        self.knowledge("import",name="notes.md",content=b64("प्रोग्रामिंग में सूची\nशिक्षा".encode()))
        self.assertEqual(self.knowledge("search",query="सूची")["results"][0]["line"],1)
        self.assertFalse(self.knowledge("search",query="astronomy")["results"])
    def test_index_rejects_duplicates_and_invalid_paths(self):
        self.knowledge("import",name="a.txt",content=b64(b"Hello"))
        for name,content in [("a2.txt",b64(b"Hello")),("../x.txt",b64(b"Hello")),("a.exe",b64(b"Hello")),("a.txt","?"),("a.txt",b64(b"\x00abc"))]:
            with self.subTest(name=name):
                with self.assertRaises(Problem): self.knowledge("import",name=name,content=content)
        self.assertEqual(len(self.knowledge("list")["docs"]),1)
    @patch("providers.ask")
    def test_documents_not_passed_to_model(self, model):
        self.knowledge("import",name="private.txt",content=b64(b"secret document content"))
        self.knowledge("search",query="secret")
        self.assertFalse(model.called)
        self.assertFalse(self.a.jobs)
        self.assertNotIn("secret document content",json.dumps(self.a.state()))
    @patch("providers.completion")
    def test_optional_answer_is_explicit_and_exact(self,complete):
        self.a.configure({"name":"Gemini","model":"demo","key":"fake-test-key"})
        self.knowledge("import",name="secret-filename.txt",content=b64(b"Clouds contain water droplets.\nUnrelated private passage."))
        result=self.knowledge("search",query="clouds")["results"][0]
        self.assertFalse(complete.called)
        sources=[{k:result[k] for k in ("doc","page","line","text")}]
        bad=[dict(sources[0],text="changed")]
        with self.assertRaises(Problem): self.knowledge("answer",query="clouds",provider="Gemini",sources=bad)
        self.assertFalse(complete.called)
        complete.return_value="Water droplets [1]"
        answer=self.knowledge("answer",query="clouds",provider="Gemini",sources=sources)
        self.assertEqual(answer["answer"],"Water droplets [1]")
        args=complete.call_args.args
        request=json.dumps(args[1])
        self.assertIn("Clouds contain water droplets.",request)
        self.assertNotIn("secret-filename",request)
        self.assertNotIn("Unrelated private passage",request)
        self.assertFalse(self.a.jobs)
        self.assertFalse(self.a.state()["history"])
    def test_workflow_restricted(self):
        for k in ["shell","app","search","site","media","upload","send"]:
            with self.assertRaises(Problem):
                self.flow("save",workflow=example([{"kind":k,"value":"calc"}]),due=None)
        with self.assertRaises(Problem): self.flow("save",workflow={"version":2,"name":"x","steps":[{"kind":"todo","value":"x"}]})
        with self.assertRaises(Problem): self.flow("save",workflow=example([{"kind":"timer","value":"0"}]))
        self.assertEqual(self.flow("list")["workflows"],[])
    def test_workflow_schedule_is_review_only(self):
        due=int(time.time())+20
        w=self.flow("save",workflow=example(),due=due)["workflows"][0]
        self.assertEqual(w["due"],due)
        self.assertFalse(self.a.jobs)
        self.assertFalse(self.a.state()["records"])
        with patch("level4.time.time",return_value=due+1):
            self.assertEqual(self.flow("list")["workflows"][0]["due"],due)
            self.assertFalse(self.a.jobs)
        self.assertIsNone(self.flow("clear_due",id=w["id"])["workflows"][0]["due"])
    def test_review_approval_execution_and_persistence(self):
        w=self.flow("save",workflow=example([{"kind":"todo","value":"Study chapter one"}]))["workflows"][0]
        second=Assistant(self.temp.name)
        job=second.api("workflow",{"op":"review","id":w["id"]})["job"]
        self.assertEqual(job["state"],"pending")
        self.assertFalse(second.state()["records"])
        second.job({"op":"approve","id":job["id"]})
        for _ in range(100):
            if second.job({"op":"poll","id":job["id"]})["state"]=="done":break
            time.sleep(.03)
        self.assertEqual(second.state()["records"][0]["body"],"Study chapter one")
        with self.assertRaises(Problem):second.job({"op":"approve","id":job["id"]})
        job2=second.api("workflow",{"op":"review","id":w["id"]})["job"]
        self.assertNotEqual(job["id"],job2["id"])
        second.job({"op":"cancel","id":job2["id"]})
        self.assertEqual(len(second.state()["records"]),1)
    def test_portable_round_trip(self):
        d=example()
        self.assertEqual(portable.workflow(json.loads(json.dumps(d))),d)
        with self.assertRaises(ValueError): portable.workflow(dict(d,extra=True))
    def test_pdf_page_citations(self):
        try:
            from reportlab.pdfgen import canvas
            import pypdf
        except ImportError:
            self.skipTest("Optional PDF test dependencies")
        f=io.BytesIO();p=canvas.Canvas(f)
        p.drawString(60,700,"The first page");p.showPage()
        p.drawString(60,700,"Quantum physics uses wave functions");p.save()
        self.knowledge("import",name="sample.pdf",content=b64(f.getvalue()))
        result=self.knowledge("search",query="Quantum physics")["results"][0]
        self.assertEqual(result["page"],2)
        self.assertIn("wave functions",result["text"])
    def test_http_level4_authenticated(self):
        server=Server(self.a)
        worker=threading.Thread(target=server.serve_forever,daemon=True)
        worker.start()
        try:
            def call(route,p,auth=True):
                h={"Content-Type":"application/json","Origin":server.origin,"X-Jarvis":server.token if auth else "wrong"}
                req=Request(server.origin+"/api/"+route,data=json.dumps(p).encode(),headers=h)
                return json.loads(urlopen(req,timeout=5).read())
            with self.assertRaises(HTTPError) as err:call("knowledge",{"op":"list"},False)
            self.assertEqual(err.exception.code,403)
            self.assertEqual(call("knowledge",{"op":"list"}),{"docs":[]})
            flow=call("workflow",{"op":"save","workflow":example()})["workflows"][0]
            self.assertEqual(call("workflow",{"op":"review","id":flow["id"]})["job"]["state"],"pending")
            self.assertFalse(self.a.state()["records"])
        finally:
            server.shutdown();server.server_close();worker.join(timeout=2)
