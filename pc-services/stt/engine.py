"""GPU transcription implementation, installed and run only on the Windows PC."""

from errors import SpeechFailure

MAX_AUDIO_SECONDS = 60
SAMPLE_RATE = 16000
CONTAINER_FORMATS = {"audio/webm": "matroska", "audio/ogg": "ogg", "audio/mp4": "mov"}


def decode_audio(path, content_type):
    import av
    import numpy as np

    blocks = []
    sample_count = 0
    try:
        # Force the allowed container instead of autodetecting arbitrary formats/playlists.
        with av.open(str(path), format=CONTAINER_FORMATS[content_type],
                     options={"protocol_whitelist": "file,pipe", "enable_drefs": "0"}) as container:
            if not container.streams.audio or container.streams.video:
                raise SpeechFailure(422, "INVALID_AUDIO", "An audio-only recording is required.")
            resampler = av.audio.resampler.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)

            def append(frame):
                nonlocal sample_count
                sample_count += frame.samples
                if sample_count > SAMPLE_RATE * MAX_AUDIO_SECONDS:
                    raise SpeechFailure(413, "AUDIO_TOO_LONG", "Recording exceeds 60 seconds.")
                blocks.append(frame.to_ndarray().reshape(-1))

            for frame in container.decode(audio=0):
                frame.pts = None
                for converted in resampler.resample(frame):
                    append(converted)
            for converted in resampler.resample(None):
                append(converted)
        if not sample_count:
            raise SpeechFailure(422, "INVALID_AUDIO", "No audio samples found.")
        return np.concatenate(blocks).astype(np.float32, copy=False)
    except SpeechFailure:
        raise
    except Exception as error:
        raise SpeechFailure(422, "INVALID_AUDIO", "Cannot decode recording.") from error


class WhisperEngine:
    def __init__(self, model_path):
        from faster_whisper import WhisperModel

        self.model = WhisperModel(str(model_path), device="cuda", compute_type="int8_float16",
                                  local_files_only=True, num_workers=1)

    def transcribe(self, path, content_type):
        audio = decode_audio(path, content_type)
        segments, _info = self.model.transcribe(
            audio, language="pl", task="transcribe", beam_size=1,
            vad_filter=True, condition_on_previous_text=False,
        )
        return " ".join(segment.text.strip() for segment in segments).strip()
