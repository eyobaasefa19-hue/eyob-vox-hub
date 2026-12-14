# የራስህ የOmniVoice ድምፅ አገልጋይ

ይህ አገልጋይ በGPU ላይ ይሠራል። Vercel ላይ ያለው መተግበሪያ (`/api/tts`) ከዚህ ጋር ይነጋገራል።

## 1. ለሙከራ (Google Colab)

Colab ለሙከራ ብቻ ነው፤ ቋሚ አገልግሎት አይደለም።

1. Colab ላይ Runtime → Change runtime type → **T4 GPU**።
2. `inference` ፎልደሩን ወደ Colab ስቀል (ወይም repoውን clone አድርግ)።
3. አንድ Cell ውስጥ፦

```
!pip install -r inference/requirements.txt pyngrok
import os
os.environ["TTS_SERVICE_TOKEN"] = "እዚህ-ረጅም-የዘፈቀደ-ሚስጥር-አስገባ"
```

4. ሁለተኛ Cell ውስጥ አገልጋዩን አስነሳ፦

```
import threading, uvicorn, sys
sys.path.insert(0, "inference")
import server
threading.Thread(target=lambda: uvicorn.run(server.app, host="0.0.0.0", port=8000), daemon=True).start()
```

5. ngrok ዋሻ ክፈት (የngrok ነጻ መለያ Authtoken ያስፈልጋል)፦

```
from pyngrok import ngrok
ngrok.set_auth_token("የngrok-authtoken")
print(ngrok.connect(8000).public_url)
```

6. የታተመውን `https://....ngrok-free.app` አድራሻ ወደ Vercel `TTS_SERVICE_URL` አስገባ።
   `TTS_SERVICE_TOKEN` በሁለቱም ቦታ አንድ አይነት መሆን አለበት።

## 2. ለProduction

- GPU Cloud Server (ለምሳሌ RunPod፣ Modal፣ Lambda፣ AWS g5) ላይ Docker ወይም `uvicorn server:app --host 0.0.0.0 --port 8000` ማስኬድ።
- ከፊት HTTPS (Caddy ወይም Nginx) አስቀምጥ፤ Vercel `https://` ብቻ ይቀበላል።
- ቋሚ አድራሻ ይኑረው። ngrok በProduction ላይ አትጠቀም።
- `ffmpeg` መጫን አለበት (የራስ ድምፅ ክሎን ለማድረግ)።

## ማስታወሻ

- ይህ ኮድ በOmniVoice ሰነድ መሠረት ተጽፏል፤ **እስካሁን አልተሞከረም**። Colab ላይ `/health` መመለሱን እና አንድ ፈተና ድምፅ መመረቱን አረጋግጥ።
- ይህ የReference Audio Voice Cloning ነው፤ የሞዴል Fine-tuning አይደለም።
