"""Contract only; no real audio/model inference in this test."""
import base64, json, os, sys, tempfile, types, unittest
from pathlib import Path
from fastapi.testclient import TestClient
import numpy as np
calls=[]
loads=[]
fake=types.ModuleType('faster_whisper')
audio=types.ModuleType('faster_whisper.audio')
class Model:
    def __init__(self,path,**kwargs): loads.append(path)
    def transcribe(self,waveform,**kwargs):
        calls.append(kwargs)
        return iter([types.SimpleNamespace(text='recognized fixture',avg_logprob=-.4,no_speech_prob=.1)]),None
fake.WhisperModel=Model
audio.decode_audio=lambda stream,sampling_rate:np.zeros(16000 if stream.read()!=b'short' else 100,dtype=np.float32)
sys.modules['faster_whisper']=fake
sys.modules['faster_whisper.audio']=audio
os.environ['WHISPER_PRELOAD']='0'
os.environ['WHISPER_BEAM']='3'
os.environ['WHISPER_MODEL']='small'
os.environ['WHISPER_SARAIKI_PROXY']='pa'
import model_registry as registry
import server

class ServiceContract(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old_root=registry.ROOT
        registry.ROOT=Path(self.temp.name)
        registry.ALLOW_FALLBACK=True
        server.pool=registry.ModelPool(Model)
        server.load_error=False
        loads.clear()
    def tearDown(self):
        registry.ROOT=self.old_root
        registry.ALLOW_FALLBACK=True
        self.temp.cleanup()
    def install(self,tag):
        p=registry.PROFILES[tag]
        folder=registry.ROOT/tag
        folder.mkdir()
        for file in ('model.bin','config.json','tokenizer.json','preprocessor_config.json'):
            (folder/file).touch()
        (folder/'awaaz-model.json').write_text(json.dumps({'repo':p['repo'],'token':p['token'],'quantization':'int8','revision':'fixture'}))
    def request(self,client,tag):
        return client.post('/transcribe',json={'audio':base64.b64encode(b'fixture').decode(),'language':tag})
    def test_conditioning_removes_rumble_and_never_clips(self):
        t=np.arange(16000)/16000
        voice=.01*np.sin(2*np.pi*300*t); y=server.condition(voice+.05*np.sin(2*np.pi*30*t)+.1)
        power=np.abs(np.fft.rfft(y)); self.assertLess(power[30],power[300]*.01); self.assertAlmostEqual(float(np.sqrt(np.mean(y*y))),.08,places=3)
        self.assertLessEqual(float(np.max(np.abs(server.condition(np.sign(np.sin(2*np.pi*300*t)))))),.98)
        self.assertFalse(np.any(server.condition(np.zeros(16000,dtype=np.float32))))
    def test_dedicated_routes_and_resident_model(self):
        for tag in registry.PROFILES:self.install(tag)
        with TestClient(server.app) as client:
            for tag in registry.PROFILES:
                r=self.request(client,tag)
                self.assertEqual(r.status_code,200)
                self.assertEqual(r.json()['model'],registry.PROFILES[tag]['repo'])
                self.assertEqual(r.json()['modelRoute'],'dedicated')
                self.assertEqual(calls[-1]['language'],registry.PROFILES[tag]['token'])
                self.assertEqual(calls[-1]['beam_size'],3)
                self.assertEqual(calls[-1]['task'],'transcribe')
                self.assertIn('processingMs',r.json())
            self.assertEqual(len(loads),5)
            self.request(client,'skr')
            self.assertEqual(len(loads),5)
            self.assertTrue(client.get('/health').json()['allDedicated'])
    def test_fallback_disclosed_and_strict_mode(self):
        with TestClient(server.app) as client:
            for tag in registry.PROFILES:
                r=self.request(client,tag)
                self.assertEqual(r.status_code,200)
                self.assertEqual(r.json()['modelRoute'],'proxy-fallback' if tag=='skr' else 'generic-fallback')
            self.assertEqual(loads,['small'])
            self.assertFalse(client.get('/health').json()['allDedicated'])
            registry.ALLOW_FALLBACK=False
            self.assertEqual(self.request(client,'skr').status_code,503)
    def test_invalid_language_and_duration(self):
        with TestClient(server.app) as client:
            for payload in [{'language':'xx','audio':'Zg=='},{'language':'ur','audio':base64.b64encode(b'short').decode()}]:
                self.assertEqual(client.post('/transcribe',json=payload).status_code,400)
if __name__=='__main__':unittest.main()
