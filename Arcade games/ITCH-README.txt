Arcade game library itch.io HTML5 upload

The upload ZIP keeps the existing index.html as the library homepage. It also
includes all game pages, the shared browser save/config scripts, Flipline's
shared simulation script, and TUFFBORN's complete kokoro-assets folder.

Do not rename TUFFBORN.html to index.html. The library already links to
TUFFBORN.html, and there is only one index.html in the upload.

Kokoro's model, voice, JavaScript runtime, and WebAssembly runtime are bundled
locally. Four short Kokoro race calls are prepared before the countdown so
speech generation does not compete with the race while it is running.

The model files total about 244 MiB; with the local runtime, the upload is
about 266 MiB before ZIP compression. Serve the ZIP as an itch.io HTML5 game.
Opening TUFFBORN.html directly with file:// is not supported because browsers
block local model-file fetches from file pages.

Third-party notices and licenses are in kokoro-assets.
