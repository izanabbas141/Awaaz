"""Download only safe tensor checkpoints and convert one language at a time."""
import argparse, traceback, re
import getpass
import gc
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path
import ctranslate2
from ctranslate2.converters import TransformersConverter
from huggingface_hub import HfApi, snapshot_download
from transformers import WhisperTokenizerFast, WhisperFeatureExtractor
from model_registry import PROFILES, ROOT, installed

FILES=["config.json","generation_config.json","model.safetensors","model-*.safetensors",
       "model.safetensors.index.json","tokenizer.json","tokenizer_config.json","vocab.json",
       "merges.txt","normalizer.json","added_tokens.json","special_tokens_map.json",
       "processor_config.json","preprocessor_config.json"]

def normalize_tokenizer(source):
    """Restore legacy Whisper BPE files in the temporary conversion directory."""
    fast=source/"tokenizer.json"
    if fast.is_file() and not all((source/f).is_file() for f in ("vocab.json","merges.txt")):
        from tokenizers import Tokenizer
        original=Tokenizer.from_file(str(fast))
        original.model.save(str(source))
        if not all((source/f).is_file() for f in ("vocab.json","merges.txt")):
            raise ValueError("Expected Whisper BPE vocabulary and merge rules")
        tokenizer=WhisperTokenizerFast(tokenizer_file=str(fast),
            vocab_file=str(source/"vocab.json"),merges_file=str(source/"merges.txt"))
        if tokenizer.get_vocab()!=original.get_vocab():
            raise ValueError("Token IDs changed during tokenizer normalization")
        tokenizer.save_pretrained(str(source))
        if Tokenizer.from_file(str(fast)).get_vocab()!=original.get_vocab():
            raise ValueError("Saved tokenizer does not match checkpoint vocabulary")
    elif not fast.is_file():
        WhisperTokenizerFast.from_pretrained(str(source),local_files_only=True).save_pretrained(str(source))

def prepare(tag,token):
    profile=PROFILES[tag]
    if installed(tag):
        print(f"{tag}: already prepared",flush=True)
        return
    print(f"{tag}: preparing {profile['repo']}",flush=True)
    ROOT.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=f"download-{tag}-") as tmp:
        # Pin to the resolved commit and retain the revision in the installation marker.
        revision=HfApi().model_info(profile["repo"],token=token).sha
        source=Path(snapshot_download(profile["repo"],revision=revision,token=token,
                     allow_patterns=FILES,local_dir=Path(tmp)/"source",max_workers=2))
        if not list(source.glob("model*.safetensors")):
            raise RuntimeError("No safetensors checkpoint; unsafe pickle download refused")
        config=json.loads((source/"config.json").read_text())
        if config.get("model_type")!="whisper":
            raise RuntimeError("Only Whisper models are supported")
        # Modern Transformers can store the feature extractor in processor_config.json.
        pre=source/"preprocessor_config.json"
        if not pre.is_file():
            proc=json.loads((source/"processor_config.json").read_text())
            feature=proc.get("feature_extractor",proc)
            if feature.get("feature_extractor_type")!="WhisperFeatureExtractor":
                # All configured checkpoints are Whisper Small derivatives.
                if config.get("num_mel_bins")!=80:
                    raise RuntimeError("Feature extractor configuration missing")
                feature=WhisperFeatureExtractor(feature_size=80).to_dict()
            pre.write_text(json.dumps(feature),encoding="utf-8")
        print(f"{tag}: checking tokenizer",flush=True)
        normalize_tokenizer(source)
        print(f"{tag}: converting to INT8",flush=True)
        staging=Path(tempfile.mkdtemp(prefix=f".{tag}-",dir=ROOT))
        shutil.rmtree(staging)
        try:
            TransformersConverter(str(source),copy_files=["tokenizer.json","preprocessor_config.json"],
                                  trust_remote_code=False).convert(str(staging),quantization="int8")
            if not ctranslate2.contains_model(str(staging)):
                raise RuntimeError("Invalid converted model")
            # Smoke load actual converted weights and verify the intended decoder language token.
            from tokenizers import Tokenizer
            tokenizer=Tokenizer.from_file(str(staging/"tokenizer.json"))
            if tokenizer.token_to_id("<|"+profile["token"]+"|>") is None:
                raise RuntimeError("Configured decoder token absent")
            model=ctranslate2.models.Whisper(str(staging),device="cpu",compute_type="int8",
                                          intra_threads=2,inter_threads=1)
            del model
            gc.collect()
            (staging/"awaaz-model.json").write_text(json.dumps({
                "repo":profile["repo"],"token":profile["token"],"revision":revision,
                "quantization":"int8","license":profile["license"]},indent=2),encoding="utf-8")
            target=ROOT/tag
            if target.exists():
                raise RuntimeError("Existing incomplete model folder; inspect it before removing")
            os.replace(staging,target)
        finally:
            if staging.exists(): shutil.rmtree(staging)
    print(f"{tag}: dedicated model prepared and smoke-loaded",flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("languages",nargs="+",choices=list(PROFILES)+["public"])
    args=parser.parse_args()
    tags=list(dict.fromkeys(t for a in args.languages for t in (["ur","pa","ps","sd"] if a=="public" else [a])))
    failed=[]
    for tag in tags:
        token=False
        if PROFILES[tag]["gated"] and not installed(tag):
            print("Saraiki: personally request/accept access at https://huggingface.co/themohal/saraiki-whisper-small before continuing.")
            token=getpass.getpass("Paste your Hugging Face READ token (hidden); Enter to skip: ").strip()
            if not token:
                print("Saraiki not installed.")
                failed.append(tag)
                continue
        try:
            prepare(tag,token)
        except Exception as exc:
            if not PROFILES[tag]["gated"]:
                detail=traceback.format_exc()
                print(re.sub(r"hf_[A-Za-z0-9_-]+|https?://[^ ]+?\?[^\s]+","[redacted]",detail),file=sys.stderr)
            else:
                traceback.print_tb(exc.__traceback__)
            print(f"{tag}: failed ({type(exc).__name__}). Check model access, disk and converter compatibility.",file=sys.stderr,flush=True)
            failed.append(tag)
        finally:
            token=None
            gc.collect()
    print("Preparation finished. Not prepared:",", ".join(failed) or "none")
    return bool(failed)

if __name__=="__main__":
    sys.exit(main())
