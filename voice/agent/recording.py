"""A call's audio as a small Ogg/Opus file: chunks of 16-bit mono PCM go in while the call runs, the file closes at hang-up."""

import fractions
import os
import tempfile

import av
import numpy as np


class OggRecording:
    RATE = 48000  # Opus runs at 48 kHz; the pipeline's audio is resampled to it

    def __init__(self):
        fd, self.path = tempfile.mkstemp(suffix=".ogg", prefix="call-")
        os.close(fd)
        self.container = av.open(self.path, "w", format="ogg")
        self.stream = self.container.add_stream("libopus", rate=self.RATE, layout="mono")
        self.stream.bit_rate = 24000  # speech: about 11 MB an hour
        self.resampler = av.AudioResampler(format="s16", layout="mono", rate=self.RATE)
        self.samples = 0
        self.closed = False

    def write(self, pcm: bytes, rate: int):
        if self.closed or not pcm:
            return
        frame = av.AudioFrame.from_ndarray(np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype=np.int16).reshape(1, -1), format="s16", layout="mono")
        frame.sample_rate = rate
        frame.time_base = fractions.Fraction(1, rate)
        for f in self.resampler.resample(frame):
            self.samples += f.samples
            for packet in self.stream.encode(f):
                self.container.mux(packet)

    def close(self) -> bytes:
        """Finish the file and return its bytes (empty when nothing was recorded)."""
        if not self.closed:
            self.closed = True
            for f in self.resampler.resample(None):
                for packet in self.stream.encode(f):
                    self.container.mux(packet)
            for packet in self.stream.encode(None):
                self.container.mux(packet)
            self.container.close()
        data = open(self.path, "rb").read() if self.samples else b""
        os.remove(self.path)
        return data
