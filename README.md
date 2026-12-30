# Second Wind

Give it an old web project that no longer runs: Node, Python, Ruby or PHP. An agent works out what the project needs, gets it going again, and hands you a live link and a script that rebuilds it from nothing.

**Live:** https://sw-keeper-bvher.sprites.app (press *Watch BrowserQuest, from 2012, come back*, and a dead project rebuilds itself in front of you)

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## Why

Old projects die even when nobody touches them. The language moves on, packages change underneath, a script on someone else's server disappears. The code is still on GitHub, but the demo link on your CV is dead, and getting it back means an evening of reading ten-year-old error messages.

Coding agents can help, but they work on a machine full of leftovers and then tell you it's fixed. Second Wind never takes the agent's word for it.

## How it decides something is alive

A project counts as revived only when all of these are true:

1. **The machine was blank.** Every attempt starts from a wiped Sprite. A mark is left on it first, and the mark has to be gone.
2. **No agent was involved.** The final run is a plain script, `recover.sh`, replayed on that blank machine.
3. **A real browser used the app.** For example, it typed a one-off word into the to-do list, reloaded the page and saw the word again.
4. **The untouched project fails the same check.** It gets the same database and the same setup steps, and runs on the current version of its language. If it passes, the project was never dead, and Second Wind says so.
5. **The server didn't crash along the way.** Sprites restart a crashed service by themselves, so restarts are counted.

The agent writes the check, so checks are graded by what they can prove:

| Grade | What happened |
| --- | --- |
| strong | A one-off word was typed, and came back after a reload or on another user's screen |
| works | Something was done in the page and the result was seen |
| opens | The page only opened. The agent is asked for a better check, twice |

The agent may repair, but not rewrite. A single fix is limited to 500 characters, and a passing attempt may add at most 12 lines to the project's own files. The page shows every edit. A fix can't write the text its check looks for, and text left sitting in an input box doesn't count. If a harder check was tried and failed, the page shows that too.

