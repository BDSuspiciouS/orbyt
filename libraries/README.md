# Libraries inside Orbyt

These scripts build the libraries under the LGPL that Orbyt for Mac and Orbyt for Android TV use, from the sources of
their makers. They name the exact versions and settings.

- `mac/libs.sh <prefix> <work folder>`: run it on a Mac with the command line tools of Xcode. Put the `.dylib` files you
  built in place of the ones in `Orbyt.app/Contents/Resources/mac`, and sign the app again with `codesign --force --deep -s - Orbyt.app`.
- `android-tv/build.sh`: builds `libffmpegJNI.so`. Put it in the APK in place of the one in `lib/<abi>/` and sign the APK with a key of your own.

See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) for all the software Orbyt works with.
