import { useCallback, useEffect, useState } from "react";
import { initProver, generateProof } from "../utils/prover";

/**
 * React hook to initialise Noir prover and expose a `proveDistance` helper.
 *
 * For now we work in terms of the DIG_SPOTS index:
 *   - `secretIndex` is the index of the hidden treasure in DIG_SPOTS
 *   - `guessIndex` is the index of the clicked spot in DIG_SPOTS
 */
export default function useProver(secretIndex) {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await initProver();
        if (!cancelled) {
          setReady(true);
          setLoading(false);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setReady(false);
          setLoading(false);
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const proveDistance = useCallback(
    async (guessIndex) => {
      if (!ready) {
        throw new Error("Prover not ready yet");
      }
      if (secretIndex == null) {
        throw new Error("Secret index not set");
      }
      return generateProof({ secretIndex, guessIndex });
    },
    [ready, secretIndex]
  );

  return {
    ready,
    loading,
    error,
    proveDistance,
  };
}

