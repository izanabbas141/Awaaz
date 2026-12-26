"""Single-resident INT8 regional ASR. Generic fallback is explicitly identified."""
import os, base64, math, threading, io, time
import numpy as np
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
from model_registry import ModelPool, readiness, route, PROXY, BASE

THREADS=max(1,min(8,int(os.getenv('WHISPER_THREADS','2'))))
BEAM=max(1,min(5,int(os.getenv('WHISPER_BEAM','3'))))
lock=threading.Lock()
load_error=False
pool=ModelPool(lambda path: WhisperModel(path,device='cpu',compute_type='int8',cpu_threads=THREADS,num_workers=1))
# Short script-specific vocabulary, no sample names or monetary values that
# might be copied into the transcript. These are hints, not language fine-tuning.
prompts={
    'ur':'کاروبار، فروخت، گاہک، بل، ادائیگی، بقایا رقم، روپے، رعایت، سامان، فون نمبر',
    'pa':'پنجابی شاہ مکھی۔ کاروبار، وکری، گاہک، بل، ادائیگی، بقایا، روپے، رعایت، مال، فون نمبر',
    'ps':'پښتو. کاروبار، خرڅلاو، پېرودونکی، بل، تادیه، پاتې پور، روپۍ، تخفیف، توکي، شمېره',
    'sd':'سنڌي. ڪاروبار، وڪرو، گراهڪ، بل، ادائيگي، رهيل رقم، روپيا، رعايت، سامان، فون نمبر',
    'skr':'سرائیکی۔ کاروبار، وکری، گاہک، بل، ادائیگی، بقایا، روپے، رعایت، سامان، فون نمبر'
}
def condition(waveform):
    """Remove rumble below 80 Hz and bring quiet recordings to a steady level. Gain is capped so silence stays silent."""
    x=np.asarray(waveform,dtype=np.float32)
    if x.size<1600 or not np.any(x):
        return x
    spectrum=np.fft.rfft(x-x.mean())
    spectrum[np.fft.rfftfreq(x.size,1/16000)<80]=0
    x=np.fft.irfft(spectrum,x.size).astype(np.float32)
    rms=float(np.sqrt(np.mean(x*x))); peak=float(np.max(np.abs(x)))
    if rms<1e-5 or peak==0:
        return x
    return x*min(0.08/rms,0.97/peak,12.0)

def load_model(tag):
    global load_error
    try:
        result=pool.get(tag)
        load_error=False
        return result
    except Exception:
        load_error=True
        raise

def warm():
    try:
        with lock:
            tag=next((t for t,r in readiness().items() if r['route']=='dedicated'),'ur')
            load_model(tag)
    except Exception:
        pass

@asynccontextmanager
async def lifespan(app):
    if os.getenv('WHISPER_PRELOAD','1')=='1':
        threading.Thread(target=warm,daemon=True).start()
    yield

app=FastAPI(lifespan=lifespan)
class Input(BaseModel):
    audio:str
    language:str

@app.get('/health')
def health():
    languages=readiness()
    return {'status':'error' if load_error else 'ok','model':pool.key.rsplit('/',1)[-1] if pool.key else BASE,
            'loaded':pool.engine is not None,'activeLanguage':pool.active,'beam':BEAM,'threads':THREADS,
            'saraikiProxy':PROXY if languages['skr']['route']=='proxy-fallback' else None,
            'languages':languages,'allDedicated':all(r['route']=='dedicated' for r in languages.values()),
            'residentModelLimit':1}


@app.post('/transcribe')
def transcribe(body:Input):
    started=time.perf_counter()
    if body.language not in prompts or len(body.audio)>7_000_000:
        raise HTTPException(400,'Invalid input')
    try:
        raw=base64.b64decode(body.audio,validate=True)
        if not raw or len(raw)>5*1024*1024:
            raise HTTPException(400,'Invalid audio size')
        waveform=decode_audio(io.BytesIO(raw),sampling_rate=16000)
        seconds=len(waveform)/16000
        if not 0.3<=seconds<=30:
            raise HTTPException(400,'Invalid audio duration')
        waveform=condition(waveform)
        if route(body.language)['route']=='unavailable':
            raise HTTPException(503,'Language model not installed')
        with lock:
            engine,selected=load_model(body.language)
            acoustic_language=selected['acousticLanguage']
            segments,_=engine.transcribe(waveform,language=acoustic_language,task='transcribe',
                beam_size=BEAM,best_of=1,temperature=0.0,
                vad_filter=True,vad_parameters={'min_silence_duration_ms':350,'speech_pad_ms':400},
                condition_on_previous_text=False,initial_prompt=prompts[body.language])
            segments=list(segments)
        text=' '.join(x.text.strip() for x in segments).strip()
        confidence=sum(math.exp(x.avg_logprob)*(1-x.no_speech_prob) for x in segments)/max(len(segments),1)
        return {'text':text,'confidence':max(0,min(1,confidence)),'model':selected['model'],
                'modelRoute':selected['route'],'modelRevision':selected.get('revision'),
                'acousticLanguage':acoustic_language,'audioMs':round(seconds*1000),'processingMs':round((time.perf_counter()-started)*1000)}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422,'Audio could not be transcribed')
