# Clubon

Party games for one big screen and everyone's phones. The TV or laptop hosts a room with a 5-letter code; friends open the site on their phones, type the code, and play.

## What's here
- `server.js`: serves the page and relays live room state. Each player's phone only ever receives its own cards.
- `public/index.html`: the whole app (host screen, phone controller, Mumbai Traffic, buzzer test, one-screen test mode).

## Run it on your computer
```
npm install
npm start
```
Then open http://localhost:3000

## Put it online (Render, free plan)
1. New > Web Service > connect this GitHub repo.
2. Runtime: Node. Build command: `npm install`. Start command: `npm start`. Plan: Free.
3. Health check path: `/health`.

The free plan sleeps after 15 minutes with no visitors; the first visit after that takes about a minute to wake it.
