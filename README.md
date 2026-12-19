# Bounce and the Gravity Lab

Open Chapter 1, choose **Try the Gravity Lab**, and predict what will happen to the first bounce if gravity doubles. Change gravity without changing bounciness. Compare the peak, number of impacts and settling time separately.

This is the browser client. The book, chapter player and manual lab work locally. Conversation requires a separately provisioned same-origin Babel3 guest gateway at /api/bounce/. No provider key belongs in a browser. The standalone build does not enable microphone input.

## Local preview

Use Python with Zensical 0.1.7 and Node 22. From a fresh clone:

    git submodule update --init --depth 1
    npm ci --ignore-scripts
    node --test tests/*.test.mjs
    python3 tools/build.py
    node tools/stage.mjs
    python3 -m http.server 8765 --bind 127.0.0.1 -d site

Visit http://127.0.0.1:8765/chapters/01-what-is-a-microsim/ . To test the running site, install Chromium with node_modules/.bin/playwright install chromium --only-shell and run node --test tests/*.spec.mjs.

## Credits and scope

Dan McCreary created [MicroSims](https://github.com/dmccreary/microsims) and the Bounce character. This noncommercial adaptation adds a persistent tutor shell, a Chapter 1 player and shared lab controls. Book and character adaptations remain [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The [Bounce player](https://github.com/yaniv256/bounce-avatar) ships under its separate LICENSE-CODE and LICENSE-ART. The build stages the browser subset only. Once.js provides observation, event and cue handling.
