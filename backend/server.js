/**
 * Node prover server for ZK Treasure Hunt.
 * Serves real Noir proofs so the frontend doesn't need browser wasm.
 *
 * Prereq: compile the circuit from repo root:
 *   cd circuits/treasure && nargo compile
 *
 * Run: cd backend && npm install && npm start
 * Default: http://localhost:3001
 */

import { createRequire } from "node:module";
import express from "express";
import cors from "cors";
import { UltraHonkBackend } from "@aztec/bb.js";
import { Noir } from "@noir-lang/noir_js";

const require = createRequire(import.meta.url);
const circuit = require("../circuits/treasure/target/treasure.json");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 3001;

let noir = null;
let backend = null;

async function getNoir() {
  if (!noir) {
    backend = new UltraHonkBackend(circuit.bytecode);
    noir = new Noir(circuit);
  }
  return { noir, backend };
}

app.get("/health", (_, res) => {
  res.json({ ok: true });
});

app.post("/prove", async (req, res) => {
  try {
    const { secretIndex, guessIndex } = req.body;
    if (typeof secretIndex !== "number" || typeof guessIndex !== "number") {
      return res.status(400).json({ error: "secretIndex and guessIndex must be numbers" });
    }

    const distance = Math.abs(secretIndex - guessIndex);
    const input = {
      secret_x: secretIndex,
      secret_y: 0,
      guess_x: guessIndex,
      guess_y: 0,
      distance,
    };

    const { noir: n, backend: b } = await getNoir();
    const { witness } = await n.execute(input);
    const { proof, publicInputs } = await b.generateProof(witness);

    // Serialize proof (Uint8Array) for JSON
    const proofEnc = Buffer.from(proof).toString("base64");
    res.json({ distance, proof: proofEnc, publicInputs });
  } catch (err) {
    console.error("Prove error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.listen(PORT, () => {
  console.log(`Prover server at http://localhost:${PORT}`);
});
