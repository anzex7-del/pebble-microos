#include "pebble_contacts.h"
#include "tal_api.h"
#include <string.h>

static MUTEX_HANDLE lock;
static pb_contact contacts[PB_CONTACT_COUNT];
static bool readable[PB_CONTACT_COUNT];
static uint32_t generation;
static const char *const keys[PB_CONTACT_COUNT] = {
    "pebble.qr.v1.1", "pebble.qr.v1.2", "pebble.qr.v1.3", "pebble.qr.v1.4", "pebble.qr.v1.5"
};

/* Called after KV initialization, before USB and UI start. */
void pb_contacts_init(void)
{
    if (tal_mutex_create_init(&lock) != OPRT_OK) { lock = NULL; return; }
    for (unsigned i = 0; i < PB_CONTACT_COUNT; ++i) {
        uint8_t *data = NULL;
        size_t len = 0;
        OPERATE_RET ret = tal_kv_get(keys[i], &data, &len);
        if (ret == OPRT_NOT_FOUND) readable[i] = true;
        if (ret != OPRT_OK) continue;
        if (len == sizeof(pb_contact) && pb_contact_valid((const pb_contact *)data)) {
            memcpy(&contacts[i], data, len);
            readable[i] = true;
        }
        tal_kv_free(data);
    }
}

bool pb_contacts_get(unsigned slot, pb_contact *out)
{
    if (!lock || slot >= PB_CONTACT_COUNT || !out) return false;
    tal_mutex_lock(lock);
    bool ok = readable[slot];
    if (ok) *out = contacts[slot];
    tal_mutex_unlock(lock);
    return ok;
}

uint32_t pb_contacts_generation(void)
{
    if (!lock) return 0;
    tal_mutex_lock(lock);
    uint32_t current = generation;
    tal_mutex_unlock(lock);
    return current;
}

/* Only the USB worker writes. Keep flash I/O outside the UI snapshot lock. */
bool pb_contacts_set(unsigned slot, const pb_contact *c)
{
    if (!lock || slot >= PB_CONTACT_COUNT || !pb_contact_valid(c)) return false;
    if (readable[slot] && !memcmp(&contacts[slot], c, sizeof(*c))) return true;
    if (tal_kv_set(keys[slot], (const uint8_t *)c, sizeof(*c)) != OPRT_OK) return false;
    tal_mutex_lock(lock);
    contacts[slot] = *c;
    readable[slot] = true;
    ++generation;
    tal_mutex_unlock(lock);
    return true;
}
