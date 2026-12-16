# Hugging Face Space (Docker SDK) image for the OmniVoice TTS server.
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
USER user
ENV PATH="/home/user/.local/bin:$PATH" PYTHONUNBUFFERED=1
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user server.py .

# Hugging Face Spaces expects port 7860.
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "7860"]
