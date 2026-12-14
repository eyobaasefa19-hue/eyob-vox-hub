"""
Eyob Vox Hub - OmniVoice inference server.

Runs on a GPU machine (Colab for testing, a GPU cloud server for production).
The Next.js app calls POST /v1/tts with a shared secret token.

API (verified against the OmniVoice documentation, not yet run by the author):
  model = OmniVoice.from_pretrained(id, device_map="cuda:0", dtype=torch.float16)
  audio = model.generate(text=..., ref_audio=..., ref_text=...)  # list of np.ndarray, 24 kHz
"""
import hmac
import io
import os
import subprocess
import tempfile
import threading
from contextlib import asynccontextmanager

import soundfile as sf
import torch
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from omnivoice import OmniVoice

MODEL_ID = os.environ.get("OMNIVOICE_MODEL", "african-low-resource/omnivoice-amharic")
TOKEN = os.environ.get("TTS_SERVICE_TOKEN", "")
SAMPLE_RATE = 24000
MAX_CHARS = 800
MAX_REF_BYTES = 25 * 1024 * 1024
MAX_REF_SECONDS = 12

state: dict = {"model": None}
gpu_lock = threading.Lock()  # one generation at a time on the GPU


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not TOKEN or len(TOKEN) < 16:
        raise RuntimeError("Set TTS_SERVICE_TOKEN to a random secret of 16+ characters.")
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device.startswith("cuda") else torch.float32
    state["model"] = OmniVoice.from_pretrained(MODEL_ID, device_map=device, dtype=dtype)
    yield


app = FastAPI(lifespan=lifespan)


def check_token(authorization: str | None) -> None:
    expected = f"Bearer {TOKEN}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="unauthorized")


def to_reference_wav(raw: bytes, workdir: str) -> str:
    """Convert any browser/phone recording to a short 24 kHz mono WAV."""
    src = os.path.join(workdir, "ref_in")
    dst = os.path.join(workdir, "ref.wav")
    with open(src, "wb") as f:
        f.write(raw)
    result = subprocess.run(
        ["ffmpeg", "-y", "-i", src, "-t", str(MAX_REF_SECONDS),
         "-ac", "1", "-ar", str(SAMPLE_RATE), dst],
        capture_output=True,
        timeout=60,
    )
    if result.returncode != 0 or not os.path.exists(dst):
        raise HTTPException(status_code=400, detail="reference audio could not be read")
    return dst


@app.get("/health")
def health():
    return {"ok": state["model"] is not None, "model": MODEL_ID}


@app.post("/v1/tts")
def tts(
    text: str = Form(...),
    ref_text: str | None = Form(None),
    ref_audio: UploadFile | None = File(None),
    authorization: str | None = Header(None),
):
    check_token(authorization)

    text = text.strip()
    if not text or len(text) > MAX_CHARS:
        raise HTTPException(status_code=400, detail="invalid text length")

    model = state["model"]
    if model is None:
        raise HTTPException(status_code=503, detail="model not loaded")

    with tempfile.TemporaryDirectory() as workdir:
        kwargs = {"text": text}

        if ref_audio is not None:
            raw = ref_audio.file.read(MAX_REF_BYTES + 1)
            if not raw or len(raw) > MAX_REF_BYTES:
                raise HTTPException(status_code=400, detail="invalid reference audio size")
            kwargs["ref_audio"] = to_reference_wav(raw, workdir)
            if ref_text and ref_text.strip():
                kwargs["ref_text"] = ref_text.strip()

        with gpu_lock:
            audio = model.generate(**kwargs)

        buffer = io.BytesIO()
        sf.write(buffer, audio[0], SAMPLE_RATE, format="WAV", subtype="PCM_16")

    return Response(content=buffer.getvalue(), media_type="audio/wav")
