#include "pebble_contacts.h"
#include "pebble_link.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

int main(void)
{
    pb_contact c = {.label = "Profile", .payload = "https://example.org/me"};
    pb_contact decoded;
    char encoded[PB_CONTACT_WIRE_MAX + 1];
    pb_contact_encode(&c, encoded);
    assert(pb_contact_decode(encoded, &decoded));
    assert(!strcmp(c.label, decoded.label) && !strcmp(c.payload, decoded.payload));
    assert(pb_contact_decode("41:f09f9087", &decoded)); /* UTF-8 rabbit */
    assert(pb_contact_decode("41:410d0a42", &decoded));
    assert(pb_contact_decode(":", &decoded) && !decoded.label[0] && !decoded.payload[0]);

    const char *bad[] = {"", "41", ":41", "41:", "4:41", "41:GG", "41:41:42",
                         "41:410042", "2041:41", "4120:41", "ff:41", "41:0a20",
                         "41:1b", "41:7f", "41:80", "41:e282", "41:c080", "41:eda080",
                         "41:f4908080", "41:c241"};
    for (size_t i = 0; i < sizeof(bad)/sizeof(*bad); ++i) assert(!pb_contact_decode(bad[i], &decoded));

    memset(c.label, 'A', PB_CONTACT_LABEL_MAX);
    memset(c.payload, 'z', PB_CONTACT_PAYLOAD_MAX);
    pb_contact_encode(&c, encoded);
    assert(strlen(encoded) == PB_CONTACT_WIRE_MAX);
    pb_usb_line frame = {0};
    const char *prefix = "PEBBLE QR PUT 5 ";
    for (const char *p = prefix; *p; ++p) assert(!pb_usb_line_feed(&frame, *p));
    for (const char *p = encoded; *p; ++p) assert(!pb_usb_line_feed(&frame, *p));
    assert(pb_usb_line_feed(&frame, '\n'));
    assert(pb_contact_decode(frame.text + strlen(prefix), &decoded));
    assert(!memcmp(&c, &decoded, sizeof(c)));
    c.payload[PB_CONTACT_PAYLOAD_MAX] = 'z';
    assert(!pb_contact_valid(&c));
    puts("Contact payload validation and maximum USB frame passed.");
    return 0;
}
