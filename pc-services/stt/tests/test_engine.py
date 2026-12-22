import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine import decode_audio, WhisperEngine, SAMPLE_RATE
from errors import SpeechFailure


class AudioBlock:
    def __init__(self, samples):
        self.samples = samples

    def to_ndarray(self):
        return self

    def reshape(self, _shape):
        return self

    def astype(self, _dtype, copy=False):
        return self


class DecodeTests(unittest.TestCase):
    def decode(self, seconds, video=False):
        class Container:
            streams = SimpleNamespace(audio=[object()], video=[object()] if video else [])

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def decode(self, audio):
                return (AudioBlock(SAMPLE_RATE) for _ in range(seconds))

        class Resampler:
            def __init__(self, **_kwargs):
                pass

            def resample(self, frame):
                return [] if frame is None else [frame]

        av = SimpleNamespace(open=lambda *args, **kwargs: Container(),
                             audio=SimpleNamespace(resampler=SimpleNamespace(AudioResampler=Resampler)))
        numpy = SimpleNamespace(float32="float32", concatenate=lambda blocks: AudioBlock(sum(b.samples for b in blocks)))
        with patch.dict(sys.modules, {"av": av, "numpy": numpy}):
            return decode_audio("test.webm", "audio/webm")

    def test_limit_is_based_on_decoded_samples(self):
        # Given / When / Then
        self.assertEqual(self.decode(60).samples, 60 * SAMPLE_RATE)
        with self.assertRaises(SpeechFailure) as result:
            self.decode(61)
        self.assertEqual(result.exception.code, "AUDIO_TOO_LONG")
        self.assertEqual(result.exception.status, 413)

    def test_empty_audio_and_video_are_rejected(self):
        # Given / When / Then
        for seconds, video in [(0, False), (1, True)]:
            with self.assertRaises(SpeechFailure) as result:
                self.decode(seconds, video)
            self.assertEqual(result.exception.code, "INVALID_AUDIO")

    def test_model_stays_local_and_uses_polish_transcription(self):
        # Given
        settings = {}

        class Model:
            def __init__(self, path, **kwargs):
                settings.update(kwargs)

            def transcribe(self, audio, **kwargs):
                settings.update(kwargs)
                return iter([SimpleNamespace(text=" Cześć ")]), None

        with patch.dict(sys.modules, {"faster_whisper": SimpleNamespace(WhisperModel=Model)}):
            engine = WhisperEngine("local-model")
        # When
        with patch("engine.decode_audio", return_value=AudioBlock(1)):
            text = engine.transcribe("test.webm", "audio/webm")
        # Then
        self.assertEqual(text, "Cześć")
        self.assertTrue(settings["local_files_only"])
        self.assertEqual(settings["device"], "cuda")
        self.assertEqual(settings["language"], "pl")
        self.assertEqual(settings["task"], "transcribe")


if __name__ == "__main__":
    unittest.main()
