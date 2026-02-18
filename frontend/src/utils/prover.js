// Prover client: calls the Node prover server over HTTP for real ZK proofs.
// No browser wasm — proofs run on the backend (see backend/server.js).
//
// Start the prover server first:
//   cd backend && npm install && npm start
// Then run the frontend; it will use VITE_PROVER_URL or http://localhost:3001.

const PROVER_URL = import.meta.env?.VITE_PROVER_URL ?? "http://localhost:3001";

let initPromise = null;

/**
 * Ensure the prover server is up; throws if unreachable.
 */
export async function initProver() {
  if (!initPromise) {
    initPromise = (async () => {
      const r = await fetch(`${PROVER_URL}/health`);
      if (!r.ok) throw new Error("Prover server not ready");
    })();
  }
  await initPromise;
}

/**
 * Generate a ZK proof via the backend. Returns { distance, proof, publicInputs }.
 */
export async function generateProof({ secretIndex, guessIndex }) {
  await initProver();

  const res = await fetch(`${PROVER_URL}/prove`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secretIndex, guessIndex }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = data.error ?? res.statusText;
    throw new Error(msg);
  }

  return res.json();
}
