package audio

import (
	"bufio"
	"encoding/binary"
	"os"
)

// PCM holds decoded interleaved float32 audio samples in [-1, 1].
type PCM struct {
	Rate     int
	Channels int
	Samples  []float32
}

func (p *PCM) SampleCount() int {
	if p == nil || p.Channels <= 0 {
		return 0
	}
	return len(p.Samples) / p.Channels
}

func (p *PCM) DurationSeconds() float64 {
	if p == nil || p.Rate <= 0 || p.Channels <= 0 {
		return 0
	}
	return float64(len(p.Samples)/p.Channels) / float64(p.Rate)
}

// WriteWAV writes interleaved signed 16-bit PCM samples as a standard RIFF WAV file.
func WriteWAV(path string, rate, channels int, pcm []int16) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()

	dataBytes := uint32(len(pcm) * 2)
	var hdr [44]byte
	copy(hdr[0:4], "RIFF")
	binary.LittleEndian.PutUint32(hdr[4:8], 36+dataBytes)
	copy(hdr[8:16], "WAVEfmt ")
	binary.LittleEndian.PutUint32(hdr[16:20], 16)
	binary.LittleEndian.PutUint16(hdr[20:22], 1)
	binary.LittleEndian.PutUint16(hdr[22:24], uint16(channels))
	binary.LittleEndian.PutUint32(hdr[24:28], uint32(rate))
	binary.LittleEndian.PutUint32(hdr[28:32], uint32(rate*channels*2))
	binary.LittleEndian.PutUint16(hdr[32:34], uint16(channels*2))
	binary.LittleEndian.PutUint16(hdr[34:36], 16)
	copy(hdr[36:40], "data")
	binary.LittleEndian.PutUint32(hdr[40:44], dataBytes)

	bw := bufio.NewWriterSize(f, 1<<16)
	if _, err := bw.Write(hdr[:]); err != nil {
		return err
	}
	if len(pcm) > 0 {
		if err := binary.Write(bw, binary.LittleEndian, pcm); err != nil {
			return err
		}
	}
	return bw.Flush()
}
