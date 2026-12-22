"""Standalone Windows PC service. Never launched by the Node backend or server Compose."""

import hmac
import json
import os
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from errors import SpeechFailure

MAX_AUDIO_BYTES = 5 * 1024 * 1024
CONTENT_TYPES = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a"}


def create_server(host, port, token, transcribe):
    if len(token) < 32 or any(char.isspace() for char in token):
        raise ValueError("STT_API_TOKEN must contain at least 32 characters without whitespace.")
    slot = threading.BoundedSemaphore(1)

    class Handler(BaseHTTPRequestHandler):
        # A request has a bounded upload and a single response; no streaming or persistent connection.
        timeout = 15

        def log_message(self, *_args):
            pass  # Do not log audio, transcripts, headers or authentication tokens.

        def respond(self, status, data):
            payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            self.wfile.write(payload)

        def authenticated(self):
            supplied = self.headers.get("Authorization", "").encode("utf-8")
            expected = ("Bearer " + token).encode("utf-8")
            if hmac.compare_digest(supplied, expected):
                return True
            self.respond(401, {"code": "UNAUTHORIZED", "error": "Invalid STT token."})
            return False

        def do_GET(self):
            if not self.authenticated():
                return
            self.respond(200 if self.path == "/health" else 404,
                         {"status": "ok"} if self.path == "/health" else {"code": "NOT_FOUND"})

        def do_POST(self):
            if not self.authenticated():
                return
            if self.path != "/transcribe":
                self.respond(404, {"code": "NOT_FOUND"})
                return
            content_type = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
            if content_type not in CONTENT_TYPES:
                self.respond(415, {"code": "UNSUPPORTED_AUDIO", "error": "Unsupported audio format."})
                return
            try:
                if self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length", [])) != 1:
                    raise ValueError()
                length = int(self.headers["Content-Length"])
                if length <= 0:
                    raise ValueError()
            except (ValueError, TypeError):
                self.respond(400, {"code": "INVALID_AUDIO", "error": "A positive Content-Length is required."})
                return
            if length > MAX_AUDIO_BYTES:
                self.respond(413, {"code": "AUDIO_TOO_LARGE", "error": "Audio exceeds 5 MiB."})
                return
            if not slot.acquire(blocking=False):
                self.respond(429, {"code": "STT_BUSY", "error": "Another recording is being processed."})
                return
            try:
                with TemporaryDirectory(prefix="tudruj-stt-") as temporary:
                    audio_path = Path(temporary) / ("recording" + CONTENT_TYPES[content_type])
                    with audio_path.open("wb") as audio:
                        remaining = length
                        while remaining:
                            chunk = self.rfile.read(min(64 * 1024, remaining))
                            if not chunk:
                                raise SpeechFailure(422, "INVALID_AUDIO", "Incomplete recording.")
                            audio.write(chunk)
                            remaining -= len(chunk)
                    text = transcribe(audio_path, content_type).strip()
                    if not text:
                        raise SpeechFailure(422, "NO_SPEECH", "No speech was recognized.")
                    if len(text) > 4000:
                        raise SpeechFailure(422, "INVALID_AUDIO", "Transcript exceeds 4000 characters; use shorter audio.")
                # The temporary file is gone before returning either success or an error.
                self.respond(200, {"text": text, "language": "pl"})
            except SpeechFailure as error:
                self.respond(error.status, {"code": error.code, "error": str(error)})
            except (socket.timeout, TimeoutError):
                self.respond(408, {"code": "UPLOAD_TIMEOUT", "error": "Upload timed out."})
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                self.respond(500, {"code": "STT_ERROR", "error": "Local transcription failed. Check the Windows service."})
            finally:
                slot.release()

    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = False  # Graceful shutdown waits for cleanup of in-flight temporary files.
    return server


def main():
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    # Imports requiring GPU libraries are kept out of the HTTP layer and its tests.
    from engine import WhisperEngine

    token = os.environ.get("STT_API_TOKEN", "").strip()
    if len(token) < 32 or any(char.isspace() for char in token):
        raise SystemExit("Set STT_API_TOKEN (at least 32 characters, no whitespace).")
    model_path = Path(os.environ.get("STT_MODEL_PATH", "")).expanduser()
    required = ("model.bin", "config.json", "tokenizer.json")
    if not os.environ.get("STT_MODEL_PATH") or not all((model_path / name).is_file() for name in required):
        raise SystemExit("Set STT_MODEL_PATH to a complete local model directory (model.bin, config.json, tokenizer.json).")
    engine = WhisperEngine(model_path)
    server = create_server(os.environ.get("STT_HOST", "127.0.0.1"), int(os.environ.get("STT_PORT", "8765")), token, engine.transcribe)
    print("Local Polish STT is ready. Audio and transcripts are not logged.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
