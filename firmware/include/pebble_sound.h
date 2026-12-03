#ifndef PEBBLE_SOUND_H
#define PEBBLE_SOUND_H
#include <stdbool.h>
/* Called only from the speaker worker. */
bool pb_sound_play(unsigned reaction, unsigned volume, bool (*cancelled)(void));
#endif
