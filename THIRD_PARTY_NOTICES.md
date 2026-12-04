# Third-party references and dependencies

This package contains original application source and procedural preview artwork written for Anz. No source files or assets from Pip-KeyPet are bundled. The product idea and general portable-C/LVGL approach were informed by that reference.

- **Pip-KeyPet**, NovikovVisuals, MIT: https://github.com/NovikovVisuals/Pip-KeyPet . If future development copies its source/assets, preserve its applicable copyright and license notices.
- **TuyaOpen**, Tuya, Apache-2.0: https://github.com/tuya/TuyaOpen . External build SDK; source is not vendored in this repository. Compiled releases include SDK components. Initialization, configuration and build integration were written against its published APIs/examples. Preserve upstream notices in a final distribution of SDK code and components.
- **LVGL**, MIT: https://github.com/lvgl/lvgl . Included through TuyaOpen; compiled releases include LVGL. Preserve its license when distributing a binary containing LVGL.
- **System fonts**: browser preview relies on fonts already installed on the viewer's computer. No font files are redistributed.

Audit transitive SDK components and any later added fonts, icons, audio and sprite packs before commercial distribution. This package does not make ownership or trademark-clearance claims over the working name Pebble.

Numbered firmware release ZIPs collect LICENSE, COPYING and NOTICE files from the pinned SDK checkout and downloaded platform, preserving relative paths under `upstream-notices/`. This collection preserves upstream text; it is not a commercial license audit.

## Contact QR encoder

QR Code generator library (C)

Copyright (c) Project Nayuki. (MIT License)
https://www.nayuki.io/page/qr-code-generator-library

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:
- The above copyright notice and this permission notice shall be included in
  all copies or substantial portions of the Software.
- The Software is provided "as is", without warranty of any kind, express or
  implied, including but not limited to the warranties of merchantability,
  fitness for a particular purpose and noninfringement. In no event shall the
  authors or copyright holders be liable for any claim, damages or other
  liability, whether in an action of contract, tort or otherwise, arising from,
  out of or in connection with the Software or the use or other dealings in the
  Software.
