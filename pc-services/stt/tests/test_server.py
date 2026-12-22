"""Standard-library tests. No GPU, models, PyAV or faster-whisper installation required."""

import http.client
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import create_server, MAX_AUDIO_BYTES
from errors import SpeechFailure

TOKEN = "unit-test-token-" * 3


class SpeechServiceTests(unittest.TestCase):
    def setUp(self):
        self.files = []
        self.failure = None
        self.entered = threading.Event()
        self.release = threading.Event()
        self.block = False

        def transcribe(path, content_type):
            self.files.append(path)
            self.assertTrue(path.exists())
            self.assertEqual(path.read_bytes(), b"test-audio")
            self.assertEqual(content_type, "audio/webm")
            if self.block:
                self.entered.set()
                self.release.wait(3)
            if self.failure:
                raise self.failure
            return "Cześć po polsku"

        self.server = create_server("127.0.0.1", 0, TOKEN, transcribe)
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()

    def tearDown(self):
        self.release.set()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, token=TOKEN, content_type="audio/webm", body=b"test-audio", length=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        connection.request("POST", "/transcribe", body, {
            "Authorization": "Bearer " + token,
            "Content-Type": content_type,
            "Content-Length": str(len(body) if length is None else length),
        })
        response = connection.getresponse()
        result = response.status, response.read().decode("utf-8")
        connection.close()
        return result

    def test_authentication_and_upload_limits(self):
        # Given / When / Then
        self.assertEqual(self.request(token="wrong")[0], 401)
        self.assertEqual(self.request(content_type="video/webm")[0], 415)
        self.assertEqual(self.request(length=0)[0], 400)
        self.assertEqual(self.request(length=MAX_AUDIO_BYTES + 1)[0], 413)
        self.assertEqual(self.files, [])

    def test_audio_is_removed_after_success_and_failure(self):
        # Given / When / Then
        self.assertEqual(self.request()[0], 200)
        self.assertTrue(all(not path.exists() for path in self.files))
        for error, status in [(SpeechFailure(413, "AUDIO_TOO_LONG", "Too long"), 413),
                              (SpeechFailure(422, "NO_SPEECH", "Silence"), 422), (RuntimeError("Private details"), 500)]:
            self.failure = error
            code, body = self.request()
            self.assertEqual(code, status)
            self.assertNotIn("Private details", body)
            self.assertTrue(all(not path.exists() for path in self.files))

    def test_one_transcription_at_a_time(self):
        # Given
        self.block = True
        result = []
        first = threading.Thread(target=lambda: result.append(self.request()))
        first.start()
        self.assertTrue(self.entered.wait(2))
        # When / Then
        self.assertEqual(self.request()[0], 429)
        self.release.set()
        first.join()
        self.assertEqual(result[0][0], 200)
        self.assertTrue(all(not path.exists() for path in self.files))


if __name__ == "__main__":
    unittest.main()
