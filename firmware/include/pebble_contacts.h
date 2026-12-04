#ifndef PEBBLE_CONTACTS_H
#define PEBBLE_CONTACTS_H
#include <stdbool.h>
#include <stdint.h>

enum { PB_CONTACT_COUNT = 5, PB_CONTACT_LABEL_MAX = 24, PB_CONTACT_PAYLOAD_MAX = 192,
       PB_CONTACT_WIRE_MAX = 2 * (PB_CONTACT_LABEL_MAX + PB_CONTACT_PAYLOAD_MAX) + 1 };
typedef struct {
    char label[PB_CONTACT_LABEL_MAX + 1];
    char payload[PB_CONTACT_PAYLOAD_MAX + 1];
} pb_contact;

/* Both fields empty is a cleared slot. USB transports their bytes as hex. */
bool pb_contact_valid(const pb_contact *contact);
bool pb_contact_decode(const char *wire, pb_contact *out);
void pb_contact_encode(const pb_contact *contact, char wire[PB_CONTACT_WIRE_MAX + 1]);

void pb_contacts_init(void);
bool pb_contacts_get(unsigned slot, pb_contact *out);
bool pb_contacts_set(unsigned slot, const pb_contact *contact);
uint32_t pb_contacts_generation(void);
#endif
