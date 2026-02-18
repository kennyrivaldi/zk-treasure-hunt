## ZK Treasure Hunt

This project uses a Noir circuit to prove that the **distance between the secret treasure and a guess** is computed correctly, without revealing the secret location.

### Architecture

- **Circuit:** `circuits/treasure/src/main.nr` — private `(secret_x, secret_y)`, public `(guess_x, guess_y, distance)`; asserts Manhattan distance.
- **Prover (Node):** `backend/server.js` — runs Noir + Barretenberg in Node, exposes `POST /prove` and `GET /health`. No browser wasm.
- **Frontend:** `frontend/src/utils/prover.js` — calls the prover over HTTP and uses the returned `distance` for HOT/COLD hints.

### How to run

1. **Compile the Noir circuit** (once, from repo root):

   ```bash
   cd circuits/treasure
   nargo compile
   cd ../..
   ```

2. **Install and run** — either use **one terminal** or **two**:

   **Option A — One terminal (from repo root):**

   ```bash
   npm install
   cd backend && npm install && cd ..
   cd frontend && npm install && cd ..
   npm run dev
   ```

   This starts the prover and the frontend together. Open the Vite URL (e.g. `http://localhost:5173`).

   **Option B — Two terminals:**

   - Terminal 1 (prover): `cd backend && npm install && npm start` — runs at `http://localhost:3001`.
   - Terminal 2 (frontend): `cd frontend && npm install && npm run dev` — open the printed URL.

### Trust model

- The **secret** is chosen in the frontend; the frontend sends `secretIndex` and `guessIndex` to the backend. So the backend learns the secret. For a hackathon demo this is fine; for production you’d commit the treasure on-chain and have the backend only verify proofs.
- Proofs are **real** (Noir + Barretenberg); only the prover runs in Node instead of the browser.
