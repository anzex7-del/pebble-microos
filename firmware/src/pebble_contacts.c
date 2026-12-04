#include "pebble_contacts.h"
#include <stddef.h>
#include <string.h>

static bool valid_payload(const unsigned char *s, size_t len)
{
    bool content = false;
    for (size_t i = 0; i < len;) {
        unsigned first = s[i++];
        if (first < 0x80) {
            if ((first < 32 && first != '\n' && first != '\r' && first != '\t') || first == 127) return false;
            if (first > 32) content = true;
            continue;
        }
        /* RFC 3629: reject overlong encodings, surrogate halves and values above U+10FFFF. */
        if (first < 0xc2 || first > 0xf4) return false;
        unsigned extra = first < 0xe0 ? 1 : first < 0xf0 ? 2 : 3;
        if (extra > len - i) return false;
        unsigned second = s[i];
        if ((first == 0xe0 && second < 0xa0) || (first == 0xed && second >= 0xa0) ||
            (first == 0xf0 && second < 0x90) || (first == 0xf4 && second >= 0x90)) return false;
        while (extra--) if ((s[i++] & 0xc0) != 0x80) return false;
        content = true;
    }
    return content;
}

bool pb_contact_valid(const pb_contact *c)
{
    if (!c) return false;
    const char *label_end = memchr(c->label, 0, sizeof(c->label));
    const char *end = memchr(c->payload, 0, sizeof(c->payload));
    if (!label_end || !end) return false;
    if (!c->label[0]) return !c->payload[0];
    if (c->label[0] == ' ' || label_end[-1] == ' ') return false;
    for (const char *p = c->label; p < label_end; ++p)
        if ((unsigned char)*p < 32 || (unsigned char)*p > 126) return false;
    return valid_payload((const unsigned char *)c->payload, (size_t)(end - c->payload));
}

static int nibble(char value)
{
    if (value >= '0' && value <= '9') return value - '0';
    if (value >= 'a' && value <= 'f') return value - 'a' + 10;
    if (value >= 'A' && value <= 'F') return value - 'A' + 10;
    return -1;
}

static bool decode_field(const char *hex, size_t size, char *out, size_t capacity)
{
    if ((size & 1) || size / 2 >= capacity) return false;
    for (size_t i = 0; i < size; i += 2) {
        int hi = nibble(hex[i]), lo = nibble(hex[i + 1]);
        if (hi < 0 || lo < 0 || (!hi && !lo)) return false;
        *out++ = (char)(hi * 16 + lo);
    }
    *out = 0;
    return true;
}

bool pb_contact_decode(const char *wire, pb_contact *out)
{
    if (!wire || !out) return false;
    const char *sep = strchr(wire, ':');
    pb_contact c = {0};
    if (!sep || !decode_field(wire, (size_t)(sep - wire), c.label, sizeof(c.label)) ||
        !decode_field(sep + 1, strlen(sep + 1), c.payload, sizeof(c.payload)) || !pb_contact_valid(&c))
        return false;
    *out = c;
    return true;
}

static char *encode_field(char *out, const char *value)
{
    static const char digits[] = "0123456789abcdef";
    while (*value) {
        unsigned byte = (unsigned char)*value++;
        *out++ = digits[byte >> 4];
        *out++ = digits[byte & 15];
    }
    return out;
}

void pb_contact_encode(const pb_contact *c, char wire[PB_CONTACT_WIRE_MAX + 1])
{
    char *sep = encode_field(wire, c->label);
    *sep++ = ':';
    *encode_field(sep, c->payload) = 0;
}
