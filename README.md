<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png"><img src="docs/logo-light.png" alt="Second Wind" height="64"></picture></h1>

A personal agent for the projects you left behind. Give it your GitHub name and it finds your old web projects in Node, Python, Ruby and PHP. Pick one, and it works out what the project needs, gets it going again, and hands you a live link and a script that rebuilds it from nothing.

**Live:** https://sw-keeper-bvher.sprites.app (press *Watch BrowserQuest, from 2012, come back*, and a dead project rebuilds itself in front of you)

**Anyone can use it, with no account and no code.** Type your GitHub name, or the address of any old public repo.

Built for [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## Why

Old projects die even when nobody touches them. The language moves on, packages change underneath, a script on someone else's server disappears. The code is still on GitHub, but the demo link on your CV is dead, and getting it back means an evening of reading ten-year-old error messages.

Coding agents can help, but they work on a machine full of leftovers and then tell you it's fixed. Second Wind never takes the agent's word for it.

## Try it

1. **Find yours.** Type your GitHub name. The agent goes through your public repos, picks out the web projects you haven't touched for six months, says what each was built with and what has probably broken it, and suggests where to start. Your name is remembered in your own browser only.
2. **See one come back.** Press the *Watch* link on the home page. It wipes the machine and rebuilds a finished project from its script, usually in under a minute.
3. **Revive one, or all of them.** Press *Revive it* on your list, or paste any repo. Or press *Bring them all back while I sleep*: the agent works through the list by itself, up to three a night, and the page has a report for you in the morning. A rescue takes about ten minutes, and its page shows each step as it happens. Come back to the same address later if you don't want to wait.
4. **Keep the result.** You get a live link, every edit that was made, a comparison with the untouched code, and `recover.sh`, which rebuilds the project on any blank 64-bit Linux machine.

The live site allows 3 new rescues a day for each visitor and 12 in all, for repos at least six months old. [Who can do what](#who-can-do-what) has the details.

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

A project can also end up in between. If its page opens again, the untouched copy's doesn't, and nobody has shown that anything on it works, the page says **opens again**. You get the link and the script, but it never counts as revived.

The agent may repair, but not rewrite. A single fix is limited to 500 characters, and a passing attempt may add at most 12 lines to the project's own files. The page shows every edit. A fix can't write the text its check looks for, and text left sitting in an input box doesn't count. If a harder check was tried and failed, the page shows that too.

## Results

Every row is a real run on Sprites, recorded at the live link with its script and its edits. *Attempts* and *Rescue took* are from the run that succeeded; *Rebuild takes* is `recover.sh` on a blank machine, with no AI. If a rebuild stops halfway, usually because a download failed, it is tried once more from blank.

**37 of 44 projects revived.** Many of them were used to build and improve Second Wind, so the fairer number is this one: of the 25 projects it had never seen, 16 came back on their first run.

"Built with" projects were read or used while writing Second Wind, so they show that it works, not that it generalises. "Not seen before" projects were picked before their code was looked at, and every one of them is listed, revived or not.

| Project | Last changed | Untouched, on today's versions | Attempts | Rescue took | Rebuild takes | Proof |
| --- | --- | --- | --- | --- | --- | --- |
| **Built with** | | | | | | |
| [mean-todomvc](https://github.com/DaftMonk/mean-todomvc) (Node, MongoDB) | 2014 | `npm install` fails (phantomjs) | 2 | 3m 11s | 12s | strong: a to-do survives a reload |
| [N-chat](https://github.com/nswbmw/N-chat) (Node, 1,143 stars) | 2013 | crashes at start | 1 | 1m 22s | 5s | strong: two users chat |
| [Node-Mayhem](https://github.com/felixrieseberg/Node-Mayhem) (Node) | 2015 | opens, then crashes in use | 2 | 3m 26s | 9s | works: a player joins the game |
| [node-postgres-todo](https://github.com/mjhea0/node-postgres-todo) (Node, PostgreSQL) | 2016 | opens, but a to-do is never saved | 1 | 3m 49s | 19s | strong: a to-do survives a reload |
| [react-redux-universal-hot-example](https://github.com/erikras/react-redux-universal-hot-example) (Node, React, 12,045 stars) | 2016 | `npm install` fails (packages that no longer fit together) | 2 | 3m 34s | 43s | works: a counter counts |
| [forum](https://github.com/RussellLuo/forum) (Python 2, MySQL) | 2013 | crashes at start | 2 | 5m 49s | 23s | strong: register, post a thread, and it survives a reload |
| [bottle-chat](https://github.com/iurisilvio/bottle-chat) (Python 2) | 2011 | crashes at start | 3 | 3m 35s | 10s | strong: a second user sees the message |
| [DjanMon](https://github.com/mdirolf/DjanMon) (Python 2, MongoDB) | 2011 | crashes at start (Django moved on) | 1 | 2m 51s | 19s | strong: a message survives a reload |
| [django-angular-blog](https://github.com/md-mq/django-angular-blog) (Python 2, MySQL) | 2013 | `pip install` fails (Python 2 code) | 9 | 15m 07s | 30s | strong: a post survives a reload |
| [jsbin](https://github.com/jsbin/jsbin) (Node, MySQL, 4,417 stars) | 2024 | crashes at start | 10 | gave up after 14m 45s | | **not revived**: it refuses to start without the right database settings |
| [relax](https://github.com/relax/relax) (Node, React, MongoDB, 8,082 stars) | 2017 | crashes at start | 10 | gave up after 34m 34s | | **not revived**: it only passed after 373 lines of new code, which is refused |
| **Not seen before, first run** | | | | | | |
| [nodecellar](https://github.com/ccoenraets/nodecellar) (Node, MongoDB, 1,188 stars) | 2012 | opens, then crashes in use | 5 | 4m 14s | 7s | strong: a new wine survives a reload |
| [nodepad](https://github.com/alexyoung/nodepad) (Node, MongoDB) | 2014 | crashes on every request | 2 | 4m 01s | 8s | strong: a note is still saved after a reload |
| [12devsNodeJsDraw](https://github.com/byrichardpowell/12devsNodeJsDraw) (Node) | 2013 | shows an error page | 6 | 7m 02s | 7s | works: drawing changes the canvas |
| [mean-chat](https://github.com/DaftMonk/mean-chat) (Node, MongoDB) | 2014 | `npm install` fails (phantomjs) | 3 | 7m 51s | 14s | strong: sign up, send a message, and it survives a reload |
| [node-chat-room](https://github.com/milon/node-chat-room) (Node) | 2015 | `npm install` fails (node-sass) | 5 | 6m 04s | 17s | strong: a second user sees the message |
| [Chat-Tutorial](https://github.com/Sly777/Chat-Tutorial-with-Node.js--Socket.io-and-Express) (Node) | 2012 | crashes at start | 4 | 3m 02s | 5s | strong: two users chat |
| [Bingo-Game](https://github.com/emrahayanoglu/Node.js--Socket.io-and-Express-based-Multiplayer-Bingo-Game) (Node) | 2012 | crashes at start | 8 | gave up after 13m 10s | | **not revived**: the page opens again, but its game rooms never appear |
| [heroku-nextjs-custom-server-express](https://github.com/mars/heroku-nextjs-custom-server-express) (Next.js 8) | 2019 | never starts | 5 | 5m 32s | 17s | opens: the page the server chooses is the one that opens |
| [react-solitaire](https://github.com/gcedo/react-solitaire) (React) | 2019 | never starts | 4 | 4m 47s | 15s | opens: the table of cards opens |
| [nextjs-express](https://github.com/mluberry/nextjs-express) (Next.js) | 2017 | never starts | 9 | 10m 51s | 26s | works: the search form starts a search |
| [mernCommentBox](https://github.com/bryantheastronaut/mernCommentBox) (React, MongoDB) | 2018 | opens, but a comment is never saved | 2 | 6m 32s | 18s | strong: a comment survives a reload |
| [laravel-todo](https://github.com/milon/laravel-todo) (PHP 5.6, Laravel 5, MySQL) | 2016 | error page | 5 | 7m 32s | 36s | strong: a to-do survives a reload |
| [laravel-4.1-simple-blog](https://github.com/5-say/laravel-4.1-simple-blog) (PHP 5.5, Laravel 4) | 2014 | error page | 2 | 3m 26s | 22s | strong: a comment survives a reload |
| [blog](https://github.com/msurguy/blog) (PHP 5.4, Laravel 3, MySQL) | 2012 | error page | 3 | 5m 03s | 26s | strong: log in and write a post |
| [phurl](https://github.com/hcuk94/phurl) (PHP 5.4, MySQL) | 2012 | crashes on every page | 9 | 21m 14s | 23s | works: a short link leads to its address |
| [cortito](https://github.com/akosma/cortito) (PHP 5.5, MySQL) | 2014 | crashes on every page | 10 | 22m 44s | 24s | works: a link is shortened |
| [SitepointMiniChat](https://github.com/bodrovis/SitepointMiniChat) (Ruby 2.3, Rails 5) | 2016 | `bundle install` fails | 5 | 10m 24s | 59s | opens: the page opens; chatting needs a Facebook or Twitter sign-in |
| [Open-Blog](https://github.com/Kami/Open-Blog) (PHP) | 2010 | opens its installer, and no further | 10 | gave up after 13m 53s | | **not revived**: the start page opens, but every post answers with an error |
| [howframework/Laravel](https://github.com/howframework/Laravel) (PHP, Laravel 3) | 2012 | error page | 10 | gave up after 9m 53s | | **not revived**: the build kept failing |
| [Brevidy](https://github.com/iwasrobbed/Brevidy) (Ruby, Rails 3) | 2013 | `bundle install` fails | 10 | gave up after 8m 52s | | **not revived**: it opens, but nothing in it could be shown to work |
| **Not seen before, failed on their first run, then tried again after a fix** | | | | | | |
| [react-hooks-todo-app](https://github.com/f/react-hooks-todo-app) (React) | 2018 | never starts | 2 | 3m 39s | 31s | strong: a to-do survives a reload |
| [Next-GraphQL-Blog](https://github.com/Alexloof/Next-GraphQL-Blog) (Next.js, MongoDB) | 2018 | page fails to load | 10 | gave up after 14m 39s | | **not revived**: its second run is waiting for the free models |
| [twitter-clone](https://github.com/scaffeinate/twitter-clone) (Ruby 2.2, Rails 4) | 2015 | `bundle install` fails | 7 | 8m 07s | 26s | strong: sign up, post, and it survives a reload |
| [reactchat](https://github.com/learnetto/reactchat) (Ruby 2.4, Rails 5, React, PostgreSQL) | 2017 | `bundle install` fails | 2 | 10m 17s | 77s | strong: a message survives a reload |
| [Ribbit-in-Rails](https://github.com/NETTUTS/Ribbit-in-Rails) (Ruby 1.9, Rails 3, PostgreSQL) | 2013 | `bundle install` fails (bcrypt) | 4 | 7m 33s | 36s | strong: sign up and post |
| **Built with, and needed more than one run** | | | | | | |
| [BrowserQuest](https://github.com/mozilla/BrowserQuest) (Node, 9,365 stars) | 2012 | `npm install` fails (sanitizer) | 6 | 12m 05s | 12s | works: a player joins the game and chats |
| [mean](https://github.com/meanjs/mean) (Node, MongoDB, 4,824 stars) | 2019 | `npm install` fails (node-sass) | 3 | 10m 34s | 31s | strong: a second user sees the message |
| [openbadges-backpack](https://github.com/mozilla/openbadges-backpack) (Node 0.10, MySQL, 861 stars) | 2018 | the sign-up page never loads | 9 | 18m 12s | 31s | strong: sign up, and the account is on the profile page |
| [codimd](https://github.com/hackmdio/codimd) (Node, PostgreSQL, 10,166 stars) | 2025 | opens, but notes answer with an error | 7 | 22m 21s | 97s | strong: a note survives a reload |
| [railscasts](https://github.com/ryanb/railscasts) (Ruby 1.9, Rails 3, MySQL, 757 stars) | 2011 | `bundle install` fails | 6 | 10m 30s | 46s | works: the feedback form is sent |
| [sample_app_rails_4](https://github.com/railstutorial/sample_app_rails_4) (Ruby 2.0, Rails 4) | 2014 | `bundle install` fails | 3 | 4m 16s | 29s | strong: a second user sees the post after a reload |
| [Simblin](https://github.com/eugenkiss/Simblin) (Python 2, Flask) | 2010 | crashes at start | 5 | 22m 15s | 14s | works: register and publish a post |
| [Flask-MongoDB-Project](https://github.com/givp/Flask-MongoDB-Project) (Python 2, MongoDB) | 2015 | crashes at start | 9 | 9m 28s | 21s | opens: the page opens |

Some projects failed first and came back later. BrowserQuest, openbadges-backpack, Simblin, react-hooks-todo-app and the Ruby projects failed on gaps in Second Wind, which were then fixed. CodiMD was turned down by a rule that counted files the app rewrites by itself. The first runs of meanjs/mean and Flask-MongoDB-Project were cut off, one by a change we made to the lab and one by the daily limit of the free models.

## How it works

```
        you                     sw-keeper (Sprite)              sw-lab, sw-lab-2 (Sprites)
  ┌────────────┐   repo    ┌──────────────────────────┐  exec  ┌────────────────────────┐
  │  browser   │ ────────▶ │ agent, browser, web page │ ─────▶ │ blank before each try  │
  └────────────┘           │ holds no keys            │  wipe  │ old runtime, database  │
        ▲                  └────────────┬─────────────┘ ─────▶ │ the project itself     │
        │                               │ connector            └───────────┬────────────┘
        │                               ▼                                  │
        │                        models (OpenRouter)                       │
        └───────────────────── live link to the revived app ◀──────────────┘
```

1. **Survey.** Plain code reads the project: when its code last changed, which language version its author wrote down, which packages it loads, which ports and databases it uses, and which files its pages ask for.
2. **Inspection.** Plain code writes a first recipe and repairs faults that need no judgement. [What it knows](#what-plain-code-already-knows) is listed below. For many projects this recipe already opens the app.
3. **First try, without AI.** If the untouched copy doesn't open, that first recipe is run from blank straight away. When it brings the page back, there is something to look at within a minute or two, even on a day when the free models have run out.
4. **Agent.** Now it has to work, not just open. The agent has four tools: `look` (run a command on the lab), `trial` (test an idea on the machine as it stands), `attempt` (a full recipe plus a check) and `give_up`. An attempt wipes the lab, replays the recipe and runs the check. The agent gets the real error back and tries again, up to ten times.
5. **Proof.** The control run on the untouched project, one more wipe, then `recover.sh` and the browser check.

Every result page has a *What the agent did* section, with what it thought at each try and what it learned.

There are two labs. Rescues use one, so bringing a finished project back never waits behind a ten-minute rescue, and two projects can be live at once.

### What plain code already knows

| | Language versions | Packages | Also handled |
| --- | --- | --- | --- |
| **Node** | 0.10 to 24 | npm as it was on the day the code last changed, or the lock file (npm, yarn, pnpm) | C++ parts compiled for that Node, packages deleted from npm fetched from their source, missing `package.json`, files imported in the wrong letter case, unbuilt Sass and Less, several processes, React (Create React App), Next.js, Nuxt, Vue, Angular, Gatsby, webpack and Vite projects started with their own tools, and labels such as `react@next` read as they were that day |
| **Python** | 2.7, 3.5 to 3.13 | PyPI as it was on that day | packages with C parts taken ready built, projects that never listed their packages, Django (`syncdb`, South and `migrate`), Flask, Bottle, web.py |
| **Ruby** | 1.9.3 to 3.4 | `Gemfile.lock`, or RubyGems as it was on that day | gems withdrawn since, dead `git://` addresses, gems with C parts compiled with older rules, Rails from 3.0, Sinatra, apps without a Gemfile |
| **PHP** | 5.4 to 8.4 | `composer.lock`, or Packagist as it was on that day | `mysql_connect` and `mcrypt`, `.htaccess` rewrite rules, Laravel from 3, CodeIgniter, plain PHP |

Databases, picked by date and started empty: MongoDB (2.6 to 7), PostgreSQL (9.6 to 16), MySQL (5.6, 5.7, or today's MariaDB) and Redis. If the project ships its tables as SQL, migrations or a Rails schema, they are loaded.

A small **front door** sits before the app when it needs one. It joins several ports behind one address, serves pages the author left to a separate web server, and tells apps that only trust `localhost` that they are on it.

### Why it needs Sprites

- **Wiping is cheap.** Restoring a checkpoint usually takes about two seconds, so every single attempt can start from blank.
- **Unknown code stays contained.** Old packages run on a Sprite with no credentials, which can only reach package registries, source hosts and a few script CDNs ([lab-policy.json](scripts/lab-policy.json)).
- **No keys anywhere.** The keeper reaches models and GitHub through Sprites connectors, and controls the lab through service grants limited to `exec`, `restore` and the app's port.
- **It can sit there.** The Sprites sleep when idle and wake on a visit, so a revived demo doesn't need a server running all month. While there is work, the keeper holds itself awake, and a scheduled wake-up starts the night's work.

### Code map

| File | Job |
| --- | --- |
| [src/finder.js](src/finder.js) | Finds one person's old web projects from their public repos, without a model |
| [src/pipeline.js](src/pipeline.js) | One rescue from start to finish, and the proof |
| [src/agent.js](src/agent.js) | The agent loop, its tools and instructions |
| [src/check.js](src/check.js) | Runs and grades browser checks |
| [src/recipe.js](src/recipe.js) | Validates a recipe and writes `recover.sh` |
| [src/survey.mjs](src/survey.mjs), [src/forensics.js](src/forensics.js) | Reading the project, the first recipe for Node, and repairs that need no AI |
| [src/python.js](src/python.js), [src/ruby.js](src/ruby.js), [src/php.js](src/php.js) | The same for the other languages: which version, which packages, how it starts |
| [src/queue.js](src/queue.js), [src/store.js](src/store.js) | Which project is on which lab, and what survives a restart |
| [src/night.js](src/night.js) | Works through a person's list while they are away |
| [src/limits.js](src/limits.js), [src/pulls.js](src/pulls.js) | What visitors may do, and when a pull request goes out |
| [src/services.js](src/services.js) | Databases of the right age |
| [src/lab.js](src/lab.js) | Wiping and running things on the lab Sprite |
| [src/model.js](src/model.js) | Races free models and moves on when one is busy |
| [src/claude.js](src/claude.js) | Claude as the paid backup: translates the conversation and counts the cost |
| [src/fence.js](src/fence.js) | Keeps the test browser away from internal addresses, so a hostile page can't use the connectors |
| [src/github.js](src/github.js) | Repo lookup, forks and pull requests |
| [src/server.js](src/server.js), [public/](public/) | The web page and its API. [public/words.js](public/words.js) turns raw results into plain sentences |

## Run your own

You need a Fly.io account, `flyctl` 0.5.34 or later, Python 3, and an OpenRouter connector (created in the Fly dashboard) that the label `sw-keeper` may use.

```sh
ACCESS_CODE=choose-something-long ./scripts/deploy.sh
```

This creates three Sprites, the grants between them, the lab's network rules and a $10 monthly spend limit on each, then starts the page. It is safe to run again, and that has been tested; a first run on an empty account has not been tested from start to finish. On the very first run it stops after creating the Sprites if there is no connector yet; add one and rerun it.

Settings, all optional: `ORG`, `KEEPER`, `LABS` (one is enough), `FLY` (path to flyctl), `LAB_LIMIT`, `KEEPER_LIMIT`, `OPEN_RESCUES_A_DAY`, `PAID_USD_A_DAY`, `PAID_UNTIL`.

### Who can do what

| | Without a code | With the access code |
| --- | --- | --- |
| Replay a revived project | Yes | Yes |
| Start a rescue | 3 a day each, 12 a day in all, for repos at least six months old | No daily limit |
| Send a pull request | No | Yes, 10 a day |

Asking for a project that is already back leads to its page instead of a second rescue. The code is kept on the server and never sent to the page. Pull requests need it because they go out under the connected GitHub account.

### When the free models run out

The free models share 1,000 calls a day, and a typical rescue takes about 16. When they are used up, a project whose page can be brought back without AI is brought back anyway, one that still opens untouched is shown as it is, and the agent finishes the job by itself after the reset. Anything harder waits for that. To carry on instead, set `PAID_USD_A_DAY` to the most you want to spend: Claude Haiku 5.5 then takes over through the Sprites Claude connector until that is gone, or the paid versions of three of the free models if there is no Claude connector. It is 0 by default, so nothing is spent. `PAID_UNTIL=2027-01-07` makes that the last day. It needs credit in the Claude Console (a Claude subscription can't be linked) or on the OpenRouter connector; without any, rescues wait as before. The most a call could cost is set aside before it is made, so an answer that never arrives still counts towards the limit. This has been tested against a stand-in only, not with real money.

### API

```sh
curl $URL/api/people/$NAME               # that person's old web projects
curl -X POST $URL/api/people/$NAME/all   # bring them all back, a few a night
curl -X POST $URL/api/jobs -H 'content-type: application/json' \
  -d '{"repo":"https://github.com/you/old-thing"}'   # {"id":"..."}
curl $URL/api/jobs/$ID                   # progress and result
curl $URL/api/jobs/$ID/recover.sh        # the script
curl -X POST $URL/api/jobs/$ID/replay    # rebuild it from blank and check it again
```

### Pull requests

With a GitHub connector on the keeper, a revived project's page can offer `recover.sh` to the project's owner. It works for any public repo, not only your own:

| The repo | What happens |
| --- | --- |
| You can write to it | A new branch and a pull request |
| Anyone else's | A fork on the connected account, a branch there, and a pull request from it |
| Archived, or closed to outside pull requests | The script stays in the fork, and the page links to it |

- There are two ways to send one, and both need the access code. Press the button on a revived project's page, or tick the box when you submit it, and the agent opens the pull request itself once the fix is proven. The limit is 10 a day.
- Without the code, you can still take `recover.sh` from the project's page and send it to the owner from your own GitHub account.
- The agent doesn't send one for a project that only opens and wasn't exercised any further. The button still works there.
- Each project gets one pull request. If its owner closes it, Second Wind doesn't open another.
- It adds one file and changes none of theirs. The branch starts at the exact commit that was tested.
- The description says that an AI agent found the fixes. Text written by the model is cleaned first, so it can't mention people, link to issues or add links.

Add `"pr":true` and `"code":"..."` when submitting a project to have the agent send it. `POST /api/jobs/$ID/pr` with `{"code":"..."}` sends one by hand, and `GET /api/jobs/$ID` shows how it is going under `pr`. The first real one is [milon/laravel-todo#4](https://github.com/milon/laravel-todo/pull/4), sent through a fork on 30 December 2026. The other cases have been tested against a stand-in for GitHub only.

`public_repo` is the only GitHub permission it needs. Let only `sw-keeper` use the connector.

### Using recover.sh yourself

It is written for a fresh Linux x64 machine with `git`, `curl` and a current Node with npm. It works inside `~/revived`, then `~/revived/run.sh` starts the app. It runs old packages with known security holes, so use a throwaway machine.

## Tests

```sh
npm install
npm test                          # browser tests are skipped if Chromium is missing
CHROME_CHANNEL=chrome npm test    # use the Chrome you already have
```

The 135 tests cover finding a person's projects, recipe validation, grading, the check runner in a real browser, what a hostile page can reach, wiping, the wording of the page, pull requests, visitor limits, the queue, the nightly list, the spending cap, and the rules for what may count as revived, using a fake lab and a fake GitHub. The results above come from real runs on Sprites.

## Limits

- Public GitHub repos of web projects in Node, Python, Ruby or PHP, up to 200 MB. Nothing for Java, .NET, Go, Elixir or mobile apps, React Native included. Plugins and themes are not apps, and it says so.
- PHP written for 5.3 or older runs on 5.4, and Ruby 1.8 code on 1.9.3, so some of it needs repairs.
- What it can prove depends on the project. An app that needs a sign-in with GitHub or Twitter opens, but nobody can sign in.
- A project that depends on an outside service that has shut down will probably not come back.
- Two labs, so one rescue at a time and two live apps at a time. When both are taken, starting another project puts away the one that has been up longest, until someone brings it back.
- A revived app is a demo, not something to run in production: its packages are as old as it is. What visitors type into it is lost at the next wipe.
- After a quiet spell the platform can take about two minutes to wipe the lab, so the first replay of the day may be slow. The page says so when it happens.
- The search reads up to 45 of a person's repos and lists up to eight. It looks at the front folder only, so a web app deep inside a larger repo can be missed.
- It uses free models, which are often busy and share a daily allowance. When that is used up, the agent's part waits until it returns at 00:01 UTC and then starts by itself, unless paid models are switched on. Rebuilding a revived project needs no model, so that always works.

## Credits

The fonts are [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Instrument Sans](https://github.com/Instrument/instrument-sans), both under the SIL Open Font License 1.1. The code is under the [MIT license](LICENSE). The revived projects belong to their authors; Second Wind only links to them and rebuilds them from GitHub.
