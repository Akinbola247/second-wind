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

## Results

Every row is a real run on Sprites, recorded at the live link with its script and its edits. *Attempts* and *Rescue took* are from the run that succeeded; *Rebuild takes* is `recover.sh` on a blank machine, with no AI.

**37 of 44 projects revived.** Many of them were used to build and improve Second Wind, so the fairer number is this one: of the 25 projects it had never seen, 16 came back on their first run.

"Built with" projects were read or used while writing Second Wind, so they show that it works, not that it generalises. "Not seen before" projects were picked before their code was looked at, and every one of them is listed, revived or not.

| Project | Last changed | Untouched, on today's versions | Attempts | Rescue took | Rebuild takes | Proof |
| --- | --- | --- | --- | --- | --- | --- |
| **Built with** | | | | | | |
| [mean-todomvc](https://github.com/DaftMonk/mean-todomvc) (Node, MongoDB) | 2014 | `npm install` fails (phantomjs) | 2 | 3m 11s | 14s | strong: a to-do survives a reload |
| [N-chat](https://github.com/nswbmw/N-chat) (Node, 1,143 stars) | 2013 | crashes at start | 1 | 1m 22s | 6s | strong: two users chat |
| [Node-Mayhem](https://github.com/felixrieseberg/Node-Mayhem) (Node) | 2015 | opens, then crashes in use | 2 | 3m 26s | 9s | works: a player joins the game |
| [node-postgres-todo](https://github.com/mjhea0/node-postgres-todo) (Node, PostgreSQL) | 2016 | opens, but a to-do is never saved | 1 | 3m 49s | 19s | strong: a to-do survives a reload |
| [react-redux-universal-hot-example](https://github.com/erikras/react-redux-universal-hot-example) (Node, React, 12,045 stars) | 2016 | `npm install` fails (packages that no longer fit together) | 2 | 3m 34s | 42s | works: a counter counts |
| [forum](https://github.com/RussellLuo/forum) (Python 2, MySQL) | 2013 | crashes at start | 2 | 5m 49s | 26s | strong: register, post a thread, and it survives a reload |
| [bottle-chat](https://github.com/iurisilvio/bottle-chat) (Python 2) | 2011 | crashes at start | 3 | 3m 35s | 11s | strong: a second user sees the message |
| [DjanMon](https://github.com/mdirolf/DjanMon) (Python 2, MongoDB) | 2011 | crashes at start (Django moved on) | 1 | 2m 51s | 20s | strong: a message survives a reload |
| [django-angular-blog](https://github.com/md-mq/django-angular-blog) (Python 2, MySQL) | 2013 | `pip install` fails (Python 2 code) | 9 | 15m 07s | 32s | strong: a post survives a reload |
| [jsbin](https://github.com/jsbin/jsbin) (Node, MySQL, 4,417 stars) | 2024 | crashes at start | 10 | gave up after 14m 45s | | **not revived**: it refuses to start without the right database settings |
| [relax](https://github.com/relax/relax) (Node, React, MongoDB, 8,082 stars) | 2017 | crashes at start | 10 | gave up after 34m 34s | | **not revived**: it only passed after 373 lines of new code, which is refused |
| **Not seen before, first run** | | | | | | |
| [nodecellar](https://github.com/ccoenraets/nodecellar) (Node, MongoDB, 1,188 stars) | 2012 | opens, then crashes in use | 5 | 4m 14s | 10s | strong: a new wine survives a reload |
| [nodepad](https://github.com/alexyoung/nodepad) (Node, MongoDB) | 2014 | crashes on every request | 2 | 4m 01s | 10s | strong: a note is still saved after a reload |
| [12devsNodeJsDraw](https://github.com/byrichardpowell/12devsNodeJsDraw) (Node) | 2013 | shows an error page | 6 | 7m 02s | 7s | works: drawing changes the canvas |
| [mean-chat](https://github.com/DaftMonk/mean-chat) (Node, MongoDB) | 2014 | `npm install` fails (phantomjs) | 3 | 7m 51s | 16s | strong: sign up, send a message, and it survives a reload |
| [node-chat-room](https://github.com/milon/node-chat-room) (Node) | 2015 | `npm install` fails (node-sass) | 5 | 6m 04s | 19s | strong: a second user sees the message |
| [Chat-Tutorial](https://github.com/Sly777/Chat-Tutorial-with-Node.js--Socket.io-and-Express) (Node) | 2012 | crashes at start | 4 | 3m 02s | 6s | strong: two users chat |
| [Bingo-Game](https://github.com/emrahayanoglu/Node.js--Socket.io-and-Express-based-Multiplayer-Bingo-Game) (Node) | 2012 | crashes at start | 8 | gave up after 13m 10s | | **not revived**: the page opens again, but its game rooms never appear |
| [heroku-nextjs-custom-server-express](https://github.com/mars/heroku-nextjs-custom-server-express) (Next.js 8) | 2019 | never starts | 5 | 5m 32s | 17s | opens: the page the server chooses is the one that opens |
| [react-solitaire](https://github.com/gcedo/react-solitaire) (React) | 2019 | never starts | 4 | 4m 47s | 14s | opens: the table of cards opens |
| [nextjs-express](https://github.com/mluberry/nextjs-express) (Next.js) | 2017 | never starts | 9 | 10m 51s | 26s | works: the search form starts a search |
| [mernCommentBox](https://github.com/bryantheastronaut/mernCommentBox) (React, MongoDB) | 2018 | opens, but a comment is never saved | 2 | 6m 32s | 19s | strong: a comment survives a reload |
| [laravel-todo](https://github.com/milon/laravel-todo) (PHP 5.6, Laravel 5, MySQL) | 2016 | error page | 5 | 7m 32s | 42s | strong: a to-do survives a reload |
| [laravel-4.1-simple-blog](https://github.com/5-say/laravel-4.1-simple-blog) (PHP 5.5, Laravel 4) | 2014 | error page | 2 | 3m 26s | 18s | strong: a comment survives a reload |
| [blog](https://github.com/msurguy/blog) (PHP 5.4, Laravel 3, MySQL) | 2012 | error page | 3 | 5m 03s | 25s | strong: log in and write a post |
| [phurl](https://github.com/hcuk94/phurl) (PHP 5.4, MySQL) | 2012 | crashes on every page | 9 | 21m 14s | 25s | works: a short link leads to its address |
| [cortito](https://github.com/akosma/cortito) (PHP 5.5, MySQL) | 2014 | crashes on every page | 10 | 22m 44s | 25s | works: a link is shortened |
| [SitepointMiniChat](https://github.com/bodrovis/SitepointMiniChat) (Ruby 2.3, Rails 5) | 2016 | `bundle install` fails | 5 | 10m 24s | 58s | opens: the page opens; chatting needs a Facebook or Twitter sign-in |
| [Open-Blog](https://github.com/Kami/Open-Blog) (PHP) | 2010 | opens its installer, and no further | 10 | gave up after 13m 53s | | **not revived**: the start page opens, but every post answers with an error |
| [howframework/Laravel](https://github.com/howframework/Laravel) (PHP, Laravel 3) | 2012 | error page | 10 | gave up after 9m 53s | | **not revived**: the build kept failing |
| [Brevidy](https://github.com/iwasrobbed/Brevidy) (Ruby, Rails 3) | 2013 | `bundle install` fails | 10 | gave up after 8m 52s | | **not revived**: it opens, but nothing in it could be shown to work |
| **Not seen before, failed on their first run, then tried again after a fix** | | | | | | |
| [react-hooks-todo-app](https://github.com/f/react-hooks-todo-app) (React) | 2018 | never starts | 2 | 3m 39s | 32s | strong: a to-do survives a reload |
| [Next-GraphQL-Blog](https://github.com/Alexloof/Next-GraphQL-Blog) (Next.js, MongoDB) | 2018 | page fails to load | 10 | gave up after 14m 39s | | **not revived**: its second run is waiting for the free models |
| [twitter-clone](https://github.com/scaffeinate/twitter-clone) (Ruby 2.2, Rails 4) | 2015 | `bundle install` fails | 7 | 8m 07s | 26s | strong: sign up, post, and it survives a reload |
| [reactchat](https://github.com/learnetto/reactchat) (Ruby 2.4, Rails 5, React, PostgreSQL) | 2017 | `bundle install` fails | 2 | 10m 17s | 68s | strong: a message survives a reload |
| [Ribbit-in-Rails](https://github.com/NETTUTS/Ribbit-in-Rails) (Ruby 1.9, Rails 3, PostgreSQL) | 2013 | `bundle install` fails (bcrypt) | 4 | 7m 33s | 32s | strong: sign up and post |
| **Built with, and needed more than one run** | | | | | | |
| [BrowserQuest](https://github.com/mozilla/BrowserQuest) (Node, 9,365 stars) | 2012 | `npm install` fails (sanitizer) | 6 | 12m 05s | 11s | works: a player joins the game and chats |
| [mean](https://github.com/meanjs/mean) (Node, MongoDB, 4,824 stars) | 2019 | `npm install` fails (node-sass) | 3 | 10m 34s | 35s | strong: a second user sees the message |
| [openbadges-backpack](https://github.com/mozilla/openbadges-backpack) (Node 0.10, MySQL, 861 stars) | 2018 | the sign-up page never loads | 9 | 18m 12s | 36s | strong: sign up, and the account is on the profile page |
| [codimd](https://github.com/hackmdio/codimd) (Node, PostgreSQL, 10,166 stars) | 2025 | opens, but notes answer with an error | 7 | 22m 21s | 108s | strong: a note survives a reload |
| [railscasts](https://github.com/ryanb/railscasts) (Ruby 1.9, Rails 3, MySQL, 757 stars) | 2011 | `bundle install` fails | 6 | 10m 30s | 39s | works: the feedback form is sent |
| [sample_app_rails_4](https://github.com/railstutorial/sample_app_rails_4) (Ruby 2.0, Rails 4) | 2014 | `bundle install` fails | 3 | 4m 16s | 27s | strong: a second user sees the post after a reload |
| [Simblin](https://github.com/eugenkiss/Simblin) (Python 2, Flask) | 2010 | crashes at start | 5 | 22m 15s | 15s | works: register and publish a post |
| [Flask-MongoDB-Project](https://github.com/givp/Flask-MongoDB-Project) (Python 2, MongoDB) | 2015 | crashes at start | 9 | 9m 28s | 21s | opens: the page opens |

Some projects failed first and came back later. BrowserQuest, openbadges-backpack, Simblin, react-hooks-todo-app and the Ruby projects failed on gaps in Second Wind, which were then fixed. CodiMD was turned down by a rule that counted files the app rewrites by itself. The first runs of meanjs/mean and Flask-MongoDB-Project were cut off, one by a change we made to the lab and one by the daily limit of the free models.

