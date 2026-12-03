#include "pebble_sound.h"
#include "pebble_controls.h"
#include "tal_api.h"
#include "tdl_audio_manage.h"

/* The registered board codec plays 16-bit mono at 16 kHz. */
enum { SAMPLE_RATE = 16000, FRAME_MS = 20, FRAME_SAMPLES = SAMPLE_RATE * FRAME_MS / 1000,
       NOTE_FRAMES = 7, LEAD_FRAMES = 2, TAIL_FRAMES = 3 };

bool pb_sound_play(unsigned reaction, unsigned volume, bool (*cancelled)(void))
{
    static const unsigned notes[][2] = {{620, 830}, {784, 988}, {523, 392}};
    static const int16_t wave[16] = {
        0, 5016, 9268, 12108, 13104, 12108, 9268, 5016,
        0, -5016, -9268, -12108, -13104, -12108, -9268, -5016
    };
    TDL_AUDIO_HANDLE_T codec = NULL;
    if (reaction >= 3 || volume < PB_VOLUME_STEP || volume > PB_VOLUME_MAX ||
        tdl_audio_find(AUDIO_CODEC_NAME, &codec) != OPRT_OK) return false;
    if (cancelled()) return true;
    if (tdl_audio_open(codec, NULL) != OPRT_OK) {
        /* The driver can fail when restoring its gain after starting capture. */
        tdl_audio_close(codec);
        return false;
    }

    bool ok = tdl_audio_volume_set(codec, volume) == OPRT_OK;
    const unsigned frames = LEAD_FRAMES + 2 * NOTE_FRAMES + TAIL_FRAMES;
    unsigned phase = 0;
    for (unsigned f = 0; ok && f < frames && !cancelled(); ++f) {
        int16_t pcm[FRAME_SAMPLES] = {0};
        if (f >= LEAD_FRAMES && f < LEAD_FRAMES + 2 * NOTE_FRAMES) {
            unsigned note = (f - LEAD_FRAMES) / NOTE_FRAMES;
            unsigned offset = (f - LEAD_FRAMES) % NOTE_FRAMES * FRAME_SAMPLES;
            for (unsigned i = 0; i < FRAME_SAMPLES; ++i) {
                unsigned pos = offset + i;
                unsigned end = NOTE_FRAMES * FRAME_SAMPLES - 1 - pos;
                unsigned gain = pos < 80 ? pos : end < 80 ? end : 80;
                pcm[i] = (int16_t)(wave[phase / (SAMPLE_RATE / 16)] * (int)gain / 80);
                phase = (phase + notes[reaction][note]) % SAMPLE_RATE;
            }
        }
        ok = tdl_audio_play(codec, (uint8_t *)pcm, sizeof(pcm)) == OPRT_OK;
    }
    /* Writes enqueue PCM. Keep the codec open for the queued duration and a
     * short DMA margin. Mute can interrupt this wait at each frame boundary. */
    for (unsigned i = 0; ok && i < frames + 2 && !cancelled(); ++i)
        tal_system_sleep(FRAME_MS);
    if (cancelled()) tdl_audio_volume_set(codec, 0);
    return tdl_audio_close(codec) == OPRT_OK && ok;
}
