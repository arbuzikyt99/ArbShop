# ArbShop Telegram Mini App

This repo contains a Telegram mini app shop with a Node.js backend and a React
webapp. The backend verifies Telegram WebApp `initData`, allows only the admin
to manage products, and stores data in Firestore with images in Firebase
Storage.

## Structure

- `server/` Node.js + Express API + Telegram bot (long polling)
- `webapp/` Vite + React mini app UI

## Server setup

1. Install dependencies:
   - `cd server`
   - `npm install`
2. Create `.env` based on `server/.env.example`.
3. Start the server:
   - `npm run dev`

## Webapp setup

1. Install dependencies:
   - `cd webapp`
   - `npm install`
2. (Optional) Create `.env` based on `webapp/.env.example` if API is on a
   different domain.
3. Start dev server:
   - `npm run dev`

## Build and serve from backend (optional)

1. Build the webapp:
   - `cd webapp`
   - `npm run build`
2. The backend will serve `webapp/dist` automatically.

