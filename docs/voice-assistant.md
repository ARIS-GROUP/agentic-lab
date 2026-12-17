# The voice assistant (Aris)

Aris is optional. It listens when you click the core (or press Space), answers aloud, and can pass your requests on to your agents.

| Part               | Engine                                                                                                    | Runs                       |
| ------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------- |
| Speech recognition | [whisper.cpp](https://github.com/ggml-org/whisper.cpp) server, `large-v3-turbo`                           | locally (GPU if available) |
| Language model     | [Ollama](https://ollama.com/), `gemma4:e4b` by default                                                    | locally                    |
| Speech             | [ElevenLabs](https://elevenlabs.io/) if a key is set, otherwise [Piper](https://github.com/rhasspy/piper) | online / locally           |

The interface and the assistant's prompts are French-first; Aris answers in French or English depending on the language you speak.

## 1. Language model

```sh
ollama pull gemma4:e4b
```

The model is loaded when you start talking and unloaded after two minutes of silence (`AGENTICLAB_CHAT_KEEP`). To try another model, set `AGENTICLAB_CHAT_MODEL`.

## 2. Speech engines

Put the engines in one folder (default `tools/voice-bin`, or `voiceDir` in the configuration):

```
voice-bin/
  bin/whisper/whisper-server.exe        whisper.cpp server build (CUDA or CPU)
  models/whisper/ggml-large-v3-turbo-q5_0.bin
  bin/piper/piper.exe                   optional, local speech
  models/piper/<voice>.onnx (+ .onnx.json)
  models/vad/silero_vad.onnx            optional: takes end on their own when you stop speaking
  models/wakeword/melspectrogram.onnx   optional: wake word (openWakeWord pipeline)
  models/wakeword/embedding_model.onnx
  models/wakeword/hey_jarvis_v0.1.onnx  stock wake word; a trained hey_aris.onnx is preferred when present
```

- whisper.cpp releases: <https://github.com/ggml-org/whisper.cpp/releases>
- Whisper models: <https://huggingface.co/ggerganov/whisper.cpp>
- Piper releases and voices: <https://github.com/rhasspy/piper>

The Beta → Voice page shows which engine was found, lets you pick a microphone, record a five-second test and choose the voice.

### Wake word and automatic end of speech

With `silero_vad.onnx` installed, a take ends by itself about 0.8 s after you stop speaking. With the wake-word models installed as well, Aris listens for the wake word as soon as the window opens — the button then reads "Dis « Hey Aris » ou clique". Both run in the window through ONNX Runtime Web; no audio leaves the machine.

- Silero VAD: <https://github.com/snakers4/silero-vad>
- openWakeWord models: <https://github.com/dscripka/openWakeWord>

Without these models, recording stays manual: one click to start, one click to send. The wake word is ignored while Aris is thinking or speaking, and the microphone button in the title bar turns everything off.

## 3. Online services (optional)

Copy `tools/voice.env.example` to `tools/voice.env` and add the keys you want. See [configuration.md](configuration.md).

## What you can ask

| You say                                | Aris does                                                     |
| -------------------------------------- | ------------------------------------------------------------- |
| "Who is busy right now?"               | Reads the live state of your agents                           |
| "What is Backend doing?"               | Summarises that agent's recent activity                       |
| "Where are we on the water rework?"    | Searches the Markdown files of your project folders           |
| "Ask Backend for a status."            | Sends the request to that agent and reports the answer        |
| "Tell all Platform agents to wrap up." | Sends to a whole studio (three agents or more asks for a yes) |
| "What did Backend say?"                | Shows the agent's last reply, without messaging it            |
| "Repeat."                              | Says its last sentence again                                  |
| "New rule: answer in two sentences."   | Adds a standing rule                                          |
| "What's the weather in Paris?"         | Open-Meteo, no key needed                                     |
| "Search the web for …"                 | Tavily or Brave, if a key is set                              |

## Improving Aris

Every exchange is kept in a structured journal (`aris/journal/<date>.jsonl` in the memory folder), with the part of the assistant that answered. Tell Aris when an answer was wrong — say "mauvaise réponse" (optionally followed by why) or use the thumbs under the answer in the chat. Then list the flagged turns with their context:

```sh
node scripts/aris-review.mjs          # turns flagged as wrong today
node scripts/aris-review.mjs --all    # every turn of the day
```

## Muting the microphone

The microphone button in the title bar is a kill switch: Aris stops hearing you at once and the microphone is released, but it keeps answering, reporting agent replies and running its tasks.

## How a request reaches an agent

Aris turns your sentence into a task and delivers it with a short headless `claude -p` run that uses Claude Code's own messaging. Delivery takes ten to fifteen seconds and counts against your Claude usage. The agent answers in its own session; AgenticLab picks the answer up through the `Stop` hook, shows it in full in the chat and has Aris say the gist.

An agent may refuse to act on a relayed message when the action needs your explicit approval. That is by design: approve it in the agent's own session.

## Privacy

- Audio never leaves the machine; it is transcribed locally.
- The language model is local. Only the text to speak goes to ElevenLabs, and only if you set a key.
- Conversations with Aris are logged as Markdown in the memory folder so you can read them back.
