"""Explicit model routing. Called under the service's inference lock."""
import gc
import json
import os
from pathlib import Path

PROFILES=json.loads(Path(__file__).with_name("model_profiles.json").read_text(encoding="utf-8"))
ROOT=Path(os.getenv("REGIONAL_MODELS_DIR","/models"))
BASE=os.getenv("WHISPER_MODEL","small")
ALLOW_FALLBACK=os.getenv("ASR_ALLOW_GENERIC_FALLBACK","1")=="1"
PROXY=os.getenv("WHISPER_SARAIKI_PROXY","pa")
if PROXY not in ("pa","ur"):
    raise ValueError("WHISPER_SARAIKI_PROXY must be pa or ur")

def installed(tag):
    folder=ROOT/tag
    try:
        meta=json.loads((folder/"awaaz-model.json").read_text(encoding="utf-8"))
        if (meta["repo"]==PROFILES[tag]["repo"] and meta["token"]==PROFILES[tag]["token"]
            and meta["quantization"]=="int8" and meta.get("revision")
            and all((folder/f).is_file() for f in ("model.bin","config.json","tokenizer.json","preprocessor_config.json"))):
            return meta
    except (OSError,ValueError,KeyError,TypeError):
        pass
    return None

def route(tag):
    p=PROFILES[tag]
    meta=installed(tag)
    if meta:
        return {"route":"dedicated","model":p["repo"],"acousticLanguage":p["token"],
                "path":str(ROOT/tag),"revision":meta["revision"]}
    return {"route":("proxy-fallback" if tag=="skr" else "generic-fallback") if ALLOW_FALLBACK else "unavailable",
            "model":BASE if ALLOW_FALLBACK else None,"acousticLanguage":PROXY if tag=="skr" else tag,
            "path":BASE if ALLOW_FALLBACK else None}

def readiness():
    return {tag:{**{k:v for k,v in route(tag).items() if k!="path"},
                 "name":p["name"],"targetModel":p["repo"],"license":p["license"],"gated":p["gated"]}
            for tag,p in PROFILES.items()}

class ModelPool:
    def __init__(self,factory):
        self.factory=factory
        self.engine=None
        self.key=None
        self.active=None

    def get(self,tag):
        r=route(tag)
        if not r["path"]:
            raise RuntimeError("Language model not installed")
        if self.key!=r["path"] or self.engine is None:
            # Free the old model before allocating the next. No simultaneous 5-model load.
            self.engine=None
            self.key=None
            self.active=None
            gc.collect()
            self.engine=self.factory(r["path"])
            self.key=r["path"]
        self.active=tag
        return self.engine,r
